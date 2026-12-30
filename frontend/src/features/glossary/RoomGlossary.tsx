import { useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import { LanguageChoice, RequiredField } from "../room/formFields";
import type { Term } from "../room/roomSchemas";
import { useRoomSession } from "../room/roomSession";
import {
  deleteErrorMessage,
  deleteRoomTerm,
  listRoomTerms,
  previewErrorMessage,
  previewRoomTerm,
  roomTermsKey,
  saveErrorMessage,
  saveRoomTerm,
  type RoomTermInput,
  type RoomTermSession,
} from "./roomTerms";
import "./roomGlossary.css";

const languages = { ko: "한국어", en: "영어", ja: "일본어", zh: "중국어" };
type Language = Term["sourceLang"];
// MVP 통역은 한국어와 영어만 오가므로 두 언어의 용어만 새로 적는다.
const newTermLanguages = ["ko", "en"] as const;
/** 화면에서 본 지금 번역과 뜻 */
type Seen = Pick<Term, "translations" | "meaning">;
type Draft = {
  sourceText: string;
  sourceLang: Language;
  translation: string;
  meaning: string;
  /** 화면에 보여 준 지금 값. 번역은 저장할 때 서버의 값과 비교한다. */
  seen?: Seen;
  /** 목록에서 골라 고치는 용어. 있으면 용어를 바꾸지 못하게 한다. */
  editing?: Term;
  /** 상대 언어를 모르면 번역을 적을 수 없다. 번역이 생겼거나 직접 적겠다고 할 때만 칸을 보여 준다. */
  showTranslation?: boolean;
  /** AI가 만든 번역을 손대지 않은 상태 */
  fromAi?: boolean;
};
// 서버와 워커는 띄어쓰기와 대소문자만 다르면 같은 용어로 본다.
const sameWord = (text: string) => text.replace(/\s+/g, "").toLowerCase();
const emptyDraft = (sourceLang: Language): Draft => ({
  sourceText: "",
  sourceLang,
  translation: "",
  meaning: "",
});
const targetOf = (source: Language): Language =>
  source === "ko" ? "en" : "ko";

/** 이 방에서만 쓰는 용어를 보고 고친다. */
export function RoomGlossary({
  session,
  speakLang,
}: {
  session: RoomTermSession;
  speakLang: Language;
}) {
  const client = useQueryClient();
  const queryKey = roomTermsKey(session.roomId);
  const terms = useQuery({
    queryKey,
    queryFn: ({ signal }) => listRoomTerms(session, signal),
    // 기본값이면 오프라인일 때 멈춘다. 저장에 실패한 뒤 다시 읽기를 기다리느라 입력이 계속 잠긴다.
    networkMode: "always",
    retry: false,
  });
  // 다른 사람이 용어를 바꾸거나 방 연결이 돌아오면 다시 읽는다. 창을 닫아 둔 동안의 변경은 열 때 읽는다.
  const { roomId } = session;
  useEffect(
    () =>
      useRoomSession.subscribe((now, before) => {
        if (now.glossaryChanges > before.glossaryChanges)
          void client.invalidateQueries({ queryKey: roomTermsKey(roomId) });
      }),
    [client, roomId],
  );
  const [draft, setDraft] = useState(() =>
    emptyDraft(speakLang === "en" ? "en" : "ko"),
  );
  const clear = () => setDraft((now) => emptyDraft(now.sourceLang));
  // 빈칸으로 저장을 눌렀을 때만 이유를 보여 준다.
  const [tried, setTried] = useState(false);
  const blank = (text: string, reason: string) =>
    tried && !text.trim() ? reason : undefined;
  // 저장, 취소, 삭제로 적던 칸이나 누른 버튼이 사라지면 키보드 위치가 창 밖으로 빠진다. 그때만 목록 제목으로 옮긴다.
  const list = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!draft.showTranslation && document.activeElement === document.body)
      list.current?.focus();
  }, [draft.showTranslation]);
  const target = targetOf(draft.sourceLang);
  const find = (
    items: Term[] | undefined,
    { sourceText, sourceLang }: { sourceText: string; sourceLang: string },
  ) =>
    items?.find(
      (item) =>
        item.sourceLang === sourceLang &&
        sameWord(item.sourceText) === sameWord(sourceText),
    );

  const save = useMutation({
    // 기본값이면 오프라인일 때 실패하지 않고 멈춰서, 저장 중 표시가 끝나지 않는다.
    networkMode: "always",
    mutationFn: (term: RoomTermInput) => saveRoomTerm(session, term),
    onSuccess: () => {
      clear();
      return client.invalidateQueries({ queryKey });
    },
    onError: async (error, term) => {
      // 응답만 받지 못하고 저장됐을 수도 있어, 어떤 실패든 목록을 다시 읽는다.
      const { data } = await terms.refetch();
      if (!(error instanceof ApiError) || error.code !== "TERM_CONFLICT")
        return;
      // 입력한 번역은 남기고, 비교할 기준만 지금 번역으로 바꾼다. 지워진 용어면 새로 적는 상태로 돌린다.
      const seen = find(data, term);
      setDraft((now) => ({ ...now, seen, editing: seen && now.editing }));
    },
  });

  const preview = useMutation({
    networkMode: "always",
    mutationFn: (asked: Draft) =>
      previewRoomTerm(session, {
        sourceText: asked.sourceText.trim(),
        sourceLang: asked.sourceLang,
        meaning: asked.meaning.trim(),
      }),
    onSuccess: (made, asked) =>
      setDraft((now) =>
        // 기다리는 동안 입력을 바꿨으면 사용자가 쓴 것을 남긴다.
        now.sourceText !== asked.sourceText ||
        now.sourceLang !== asked.sourceLang ||
        now.meaning !== asked.meaning ||
        now.translation !== asked.translation
          ? now
          : {
              ...now,
              translation: made.translations[targetOf(asked.sourceLang)] ?? "",
              seen: made.old,
              showTranslation: true,
              fromAi: true,
            },
      ),
  });

  const remove = useMutation({
    networkMode: "always",
    mutationFn: (term: Term) => deleteRoomTerm(session, term.termId),
    onSuccess: (_, term) =>
      setDraft((now) => {
        if (!find([term], now)) return now;
        // 새로 적던 용어면 입력은 남기고, 지워진 번역과 비교하지 않게 한다.
        return now.editing
          ? emptyDraft(now.sourceLang)
          : { ...now, seen: undefined };
      }),
    // 실패해도 이미 지워졌을 수 있어 목록을 다시 읽는다.
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
  const changing = save.isPending || remove.isPending;

  function resetResults() {
    setTried(false);
    save.reset();
    preview.reset();
    remove.reset();
  }

  /** 용어, 뜻, 언어를 바꾼다. AI가 만든 번역은 더는 맞지 않으므로 지우고 다시 만들게 한다. */
  function changeSource(change: Partial<Draft>) {
    setDraft({
      ...draft,
      ...(draft.fromAi && {
        translation: "",
        fromAi: false,
        showTranslation: !!draft.editing,
      }),
      ...change,
    });
  }

  function edit(term: Term) {
    resetResults();
    setDraft({
      sourceText: term.sourceText,
      sourceLang: term.sourceLang,
      translation: term.translations[targetOf(term.sourceLang)] ?? "",
      meaning: term.meaning ?? "",
      seen: term,
      editing: term,
      showTranslation: true,
    });
  }

  // 직접 적은 용어가 목록에 있으면 그 값을 보여 주고, 저장할 때 서버의 번역과 비교한다.
  const shown = draft.seen ?? find(terms.data, draft);
  const current = shown?.translations[target];
  const meaning = draft.meaning.trim();
  // 저장이 거절된 뒤에는 지금 뜻이 바뀌어 있을 수 있다. 처음 연 값과 비교해야 사용자가 바꾼 것만 안다.
  const meaningEdited = meaning !== (draft.editing?.meaning ?? "");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.showTranslation || changing || preview.isPending || !terms.data)
      return;
    resetResults();
    if (!draft.sourceText.trim() || !draft.translation.trim()) {
      // 화면 낭독기가 이유까지 읽도록 오류를 먼저 그린 뒤 초점을 옮긴다.
      flushSync(() => setTried(true));
      event.currentTarget
        .querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
      return;
    }
    const term: RoomTermInput = {
      sourceText: draft.sourceText.trim(),
      sourceLang: draft.sourceLang,
      // 바꾸지 않은 뜻은 보내지 않아 다른 사람이 쓴 뜻을 남긴다. AI 번역은 이 뜻으로 만들었으므로 뜻도 함께 저장한다.
      meaning: meaningEdited || draft.fromAi ? meaning : undefined,
      translations: { [target]: draft.translation.trim() },
      // 목록에 없으면 빈 값을 보낸다. 그사이 다른 사람이 같은 용어를 등록했다면 덮어쓰지 않고 거절된다.
      oldTranslations: shown?.translations ?? {},
    };
    save.mutate(term);
  }

  // 뜻을 바꿔도 번역은 저절로 바뀌지 않는다. AI가 새 뜻으로 만든 번역이 전과 같을 때는 알리지 않는다.
  const onlyMeaningChanged =
    meaningEdited &&
    meaning !== (shown?.meaning ?? "") &&
    !draft.fromAi &&
    draft.translation.trim() === current;
  const made = preview.data?.translations[target];
  return (
    <div className="room-terms">
      <form noValidate onSubmit={submit}>
        {!draft.editing && (
          <div className="room-terms-language">
            <p>용어 언어</p>
            <LanguageChoice
              label="용어 언어"
              name="term_lang"
              langs={newTermLanguages}
              value={draft.sourceLang}
              disabled={changing}
              onChange={(sourceLang) => {
                // 이미 고른 언어를 눌렀을 때 AI가 만든 번역을 지우지 않는다.
                if (sourceLang === draft.sourceLang) return;
                changeSource({ sourceLang, seen: undefined });
              }}
            />
          </div>
        )}
        <RequiredField
          label={languages[draft.sourceLang] + " 용어"}
          error={blank(
            draft.sourceText,
            languages[draft.sourceLang] + " 용어를 입력해 주세요.",
          )}
          maxLength={100}
          placeholder={draft.sourceLang === "en" ? "예: one shot" : "예: 확킬"}
          value={draft.sourceText}
          readOnly={!!draft.editing || save.isPending}
          onChange={(e) =>
            changeSource({
              sourceText: e.target.value,
              seen: undefined,
            })
          }
        />
        <label>
          뜻
          <input
            maxLength={200}
            placeholder="예: 기절한 적을 완전히 처치함"
            value={draft.meaning}
            readOnly={save.isPending}
            onChange={(e) => changeSource({ meaning: e.target.value })}
          />
        </label>
        <button
          type="button"
          className={draft.showTranslation ? undefined : "cr-primary"}
          disabled={
            changing ||
            preview.isPending ||
            !draft.sourceText.trim() ||
            !draft.meaning.trim()
          }
          onClick={() => {
            resetResults();
            preview.mutate(draft);
          }}
        >
          {preview.isPending
            ? "번역 만드는 중"
            : preview.isError
              ? "다시 시도"
              : "번역 만들기"}
        </button>
        {made && made === draft.translation && (
          <p role="status">
            번역을 만들었어요. 확인하고 저장하면 다음 말부터 써요.
          </p>
        )}
        {preview.isError && (
          <p role="alert">{previewErrorMessage(preview.error)}</p>
        )}
        {draft.showTranslation && (
          <RequiredField
            label={languages[target] + " 번역"}
            error={blank(
              draft.translation,
              languages[target] + " 번역을 입력해 주세요.",
            )}
            maxLength={100}
            placeholder={target === "en" ? "예: finish him" : "예: 딸피"}
            value={draft.translation}
            readOnly={save.isPending}
            // 직접 적겠다고 누른 버튼은 사라지므로, 키보드로 이어서 적을 수 있게 옮겨 준다.
            autoFocus={!draft.translation}
            onChange={(e) =>
              setDraft({
                ...draft,
                translation: e.target.value,
                fromAi: false,
                // 적는 사이 다른 사람이 고치면 목록이 바뀐다. 적기 시작할 때 본 번역과 비교해야 덮어쓰지 않는다.
                seen: shown ?? { translations: {}, meaning: null },
              })
            }
          />
        )}
        {shown?.meaning && <p>지금 뜻: {shown.meaning}</p>}
        {current && <p>지금 번역: {current}</p>}
        {onlyMeaningChanged && (
          <p role="status">
            {languages[target]} 번역은 그대로예요. 바꾸려면 다시 만들거나 직접
            고쳐 주세요.
          </p>
        )}
        {draft.showTranslation ? (
          <div className="room-terms-actions">
            <button
              type="button"
              disabled={changing}
              onClick={() => {
                resetResults();
                clear();
              }}
            >
              취소
            </button>
            <button
              type="submit"
              className="cr-primary"
              disabled={changing || preview.isPending || !terms.data}
            >
              {save.isPending ? "저장 중" : "저장"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="room-terms-direct"
            disabled={changing}
            onClick={() => setDraft({ ...draft, showTranslation: true })}
          >
            번역을 알면 직접 적기
          </button>
        )}
        {save.isSuccess && (
          <p role="status">저장했어요. 다음 말부터 이 번역을 써요.</p>
        )}
        {save.isError && <p role="alert">{saveErrorMessage(save.error)}</p>}
      </form>

      <h3 ref={list} tabIndex={-1}>
        이 방에서 고친 용어
      </h3>
      {terms.isPending && <p>용어를 불러오고 있어요.</p>}
      {terms.isError && (
        <p role="alert">
          용어를 불러오지 못했어요.{" "}
          <button type="button" onClick={() => void terms.refetch()}>
            다시 불러오기
          </button>
        </p>
      )}
      {remove.isSuccess && (
        <p role="status">지웠어요. 다음 말부터 고치기 전 번역을 써요.</p>
      )}
      {remove.isError && <p role="alert">{deleteErrorMessage(remove.error)}</p>}
      {terms.data?.length === 0 && <p>아직 고친 용어가 없어요.</p>}
      <ul>
        {terms.data?.map((term) => (
          <li key={term.termId}>
            <div>
              <b>{term.sourceText}</b>
              <span>{Object.values(term.translations).join(" · ")}</span>
              {term.meaning && <small>{term.meaning}</small>}
            </div>
            <div className="room-terms-actions">
              <button
                type="button"
                aria-label={term.sourceText + " 고치기"}
                disabled={changing}
                onClick={() => edit(term)}
              >
                고치기
              </button>
              <button
                type="button"
                aria-label={term.sourceText + " 삭제"}
                // 번역을 만드는 동안 지우면, 지우기 전 번역이 뒤늦게 와서 저장이 거절된다.
                disabled={changing || preview.isPending}
                onClick={() => {
                  resetResults();
                  // 지운 뒤에 옮기면, 그사이 새 용어를 적기 시작한 칸에서 빠져나온다.
                  list.current?.focus();
                  remove.mutate(term);
                }}
              >
                삭제
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
