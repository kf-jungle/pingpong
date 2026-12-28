import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../shared/api/client";
import type { Term } from "../room/roomSchemas";
import {
  listRoomTerms,
  saveErrorMessage,
  saveRoomTerm,
  type RoomTermInput,
  type RoomTermSession,
} from "./roomTerms";
import "./roomGlossary.css";

const languages = { ko: "한국어", en: "영어", ja: "일본어", zh: "중국어" };
type Language = Term["sourceLang"];
type Draft = {
  sourceText: string;
  sourceLang: Language;
  translation: string;
  meaning: string;
  /** 고치기 시작할 때 보이던 번역 */
  seen?: Term["translations"];
};
const empty: Draft = {
  sourceText: "",
  sourceLang: "ko",
  translation: "",
  meaning: "",
};
const targetOf = (source: Language): Language =>
  source === "ko" ? "en" : "ko";

/** 이 방에서만 쓰는 용어를 보고 고친다. */
export function RoomGlossary({ session }: { session: RoomTermSession }) {
  const client = useQueryClient();
  const queryKey = ["room-terms", session.roomId];
  const terms = useQuery({
    queryKey,
    queryFn: ({ signal }) => listRoomTerms(session, signal),
    retry: false,
  });
  const [draft, setDraft] = useState(empty);
  const target = targetOf(draft.sourceLang);
  const find = (items: Term[] | undefined, term: RoomTermInput) =>
    items?.find(
      (item) =>
        item.sourceLang === term.sourceLang &&
        item.sourceText === term.sourceText,
    );

  const save = useMutation({
    // 기본값이면 오프라인일 때 실패하지 않고 멈춰서, 저장 중 표시가 끝나지 않는다.
    networkMode: "always",
    mutationFn: (term: RoomTermInput) => saveRoomTerm(session, term),
    onSuccess: () => {
      setDraft(empty);
      return client.invalidateQueries({ queryKey });
    },
    onError: async (error, term) => {
      if (!(error instanceof ApiError) || error.code !== "TERM_CONFLICT")
        return;
      // 입력한 번역은 남기고, 비교할 기준만 지금 번역으로 바꾼다.
      const { data } = await terms.refetch();
      const seen = find(data, term)?.translations;
      setDraft((now) => ({ ...now, seen }));
    },
  });

  function edit(term: Term) {
    save.reset();
    setDraft({
      sourceText: term.sourceText,
      sourceLang: term.sourceLang,
      translation: term.translations[targetOf(term.sourceLang)] ?? "",
      meaning: term.meaning ?? "",
      seen: term.translations,
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending || !terms.data) return;
    const term: RoomTermInput = {
      sourceText: draft.sourceText.trim(),
      sourceLang: draft.sourceLang,
      meaning: draft.meaning.trim() || undefined,
      translations: { [target]: draft.translation.trim() },
    };
    // 기본 용어의 지금 번역은 아직 받아올 곳이 없다. 그 용어를 처음 고칠 때는 비교 없이 저장한다.
    term.oldTranslations = draft.seen ?? find(terms.data, term)?.translations;
    save.mutate(term);
  }

  const current = draft.seen?.[target];
  return (
    <div className="room-terms">
      <form onSubmit={submit}>
        <label>
          {languages[draft.sourceLang]} 용어
          <input
            required
            pattern=".*\S.*"
            maxLength={100}
            placeholder="예: 확킬"
            value={draft.sourceText}
            readOnly={!!draft.seen}
            onChange={(e) => setDraft({ ...draft, sourceText: e.target.value })}
          />
        </label>
        <label>
          {languages[target]} 번역
          <input
            required
            pattern=".*\S.*"
            maxLength={100}
            placeholder="예: finish him"
            value={draft.translation}
            onChange={(e) =>
              setDraft({ ...draft, translation: e.target.value })
            }
          />
        </label>
        {current && <p>지금 번역: {current}</p>}
        <label>
          뜻 (선택)
          <input
            maxLength={200}
            placeholder="예: 기절한 적을 완전히 처치함"
            value={draft.meaning}
            onChange={(e) => setDraft({ ...draft, meaning: e.target.value })}
          />
        </label>
        <div className="room-terms-actions">
          {draft.seen && (
            <button
              type="button"
              disabled={save.isPending}
              onClick={() => {
                save.reset();
                setDraft(empty);
              }}
            >
              취소
            </button>
          )}
          <button
            type="submit"
            className="cr-primary"
            disabled={save.isPending || !terms.data}
          >
            {save.isPending ? "저장 중" : "저장"}
          </button>
        </div>
        {save.isSuccess && (
          <p role="status">저장했어요. 다음 말부터 이 번역을 써요.</p>
        )}
        {save.isError && <p role="alert">{saveErrorMessage(save.error)}</p>}
      </form>

      <h3>이 방에서 고친 용어</h3>
      {terms.isPending && <p>용어를 불러오고 있어요.</p>}
      {terms.isError && (
        <p role="alert">
          용어를 불러오지 못했어요.{" "}
          <button type="button" onClick={() => void terms.refetch()}>
            다시 불러오기
          </button>
        </p>
      )}
      {terms.data?.length === 0 && <p>아직 고친 용어가 없어요.</p>}
      <ul>
        {terms.data?.map((term) => (
          <li key={term.termId}>
            <div>
              <b>{term.sourceText}</b>
              <span>{Object.values(term.translations).join(" · ")}</span>
              {term.meaning && <small>{term.meaning}</small>}
            </div>
            <button
              type="button"
              aria-label={term.sourceText + " 고치기"}
              disabled={save.isPending}
              onClick={() => edit(term)}
            >
              고치기
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
