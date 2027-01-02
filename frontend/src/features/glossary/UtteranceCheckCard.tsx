import { useDisplay } from "../../shared/display/language";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Choice } from "../room/formFields";
import { RoomDialog } from "../room/RoomDialog";
import type { UtteranceCheck } from "../room/roomSchemas";
import {
  closeUtteranceCheck,
  dropUtteranceChecks,
  useRoomSession,
} from "../room/roomSession";
import { useSession } from "../room/session";
import {
  previewErrorMessage,
  previewRoomTerm,
  roomGameChanged,
  saveErrorMessage,
  saveRoomTerm,
  type RoomTermSession,
} from "./roomTerms";
import { languageNames } from "./termList";
import "./utteranceCheck.css";

/** 누군가 내 말의 통역 확인을 요청하면 어느 화면에서든 알린다. 통화나 게임을 가리지 않게 창은 직접 눌러야 열린다. */
export function UtteranceCheckCard() {
  const { t } = useDisplay();
  const session = useSession((s) => s.current);
  const checks = useRoomSession((s) => s.utteranceChecks);
  const game = useRoomSession((s) => s.room?.game);
  const [fixing, setFixing] = useState<string>();
  const check = checks[0];
  // 동의받은 30분이 지나면 화면에서도 지운다. 고치던 중이어도 원문을 남기지 않는다.
  const expiresAt = Math.min(...checks.map((check) => check.expiresAt));
  useEffect(() => {
    if (!Number.isFinite(expiresAt)) return;
    const timer = setTimeout(
      () => dropUtteranceChecks(expiresAt),
      expiresAt - Date.now(),
    );
    return () => clearTimeout(timer);
  }, [expiresAt]);
  if (!session || !check || !game) return null;
  const close = () => closeUtteranceCheck(check.id);
  if (fixing === check.id)
    return (
      <UtteranceFix
        session={session}
        game={game}
        check={check}
        cancel={() => setFixing(undefined)}
        finish={close}
      />
    );
  return (
    <section
      className="cr-ui utterance-card"
      aria-labelledby="utterance-card-title"
    >
      <h2 id="utterance-card-title" role="status">
        {t("통역 확인 요청이 왔어요")}
        {checks.length > 1 && (
          <small>
            {t("외")} {checks.length - 1}
            {t("건")}
          </small>
        )}
      </h2>
      <Comparison check={check} />
      <div className="cr-actions">
        <button type="button" onClick={close}>
          {t("맞게 전달됐어요")}
        </button>
        <button
          type="button"
          className="cr-primary"
          onClick={() => setFixing(check.id)}
        >
          {t("뜻 고치기")}
        </button>
      </div>
    </section>
  );
}

function Comparison({ check }: { check: UtteranceCheck }) {
  const { t } = useDisplay();
  return (
    <dl className="utterance-compare">
      <div>
        <dt>{t("내가 한 말")}</dt>
        <dd lang={check.sourceLang}>{check.sourceText}</dd>
      </div>
      <div>
        <dt>
          {t("상대가")} {t(languageNames[check.lang])}
          {t("로 들은 뜻")}
        </dt>
        <dd lang={check.sourceLang}>{check.backTranslation}</dd>
      </div>
    </dl>
  );
}

// 후보에 없는 말과 뜻은 직접 적는다. 적은 글과 겹치지 않게 빈 글자로 구분한다.
const other = "";

class SaveError extends Error {}

const title = "통역 바로잡기";

function UtteranceFix({
  session,
  game,
  check,
  cancel,
  finish,
}: {
  session: RoomTermSession;
  /** 지금 방에서 하는 게임 */
  game: string;
  check: UtteranceCheck;
  /** 고치지 않고 닫으면 알림으로 돌아간다. */
  cancel: () => void;
  finish: () => void;
}) {
  const { t } = useDisplay();
  const { terms, lang, sourceLang } = check;
  const [picked, setPicked] = useState(terms[0]?.sourceText ?? other);
  const [typedTerm, setTypedTerm] = useState("");
  const [meaning, setMeaning] = useState(terms[0]?.meanings[0] ?? other);
  const [typedMeaning, setTypedMeaning] = useState("");
  // 창을 연 뒤 방장이 게임을 바꾸면 한 번 거절된다. 알린 뒤에는 지금 게임의 용어로 저장한다.
  const [seenGame, setSeenGame] = useState(game);
  const meanings =
    terms.find((term) => term.sourceText === picked)?.meanings ?? [];
  const word = (picked || typedTerm).trim();
  const meant = (meaning || typedMeaning).trim();

  const fix = useMutation({
    networkMode: "always",
    mutationFn: async (term: { sourceText: string; meaning: string }) => {
      const made = await previewRoomTerm(session, {
        ...term,
        sourceLang,
        targetLang: lang,
      });
      await saveRoomTerm(session, {
        ...term,
        sourceLang,
        translations: made.translations,
        oldTranslations: made.old.translations,
        game: seenGame,
      }).catch((error: unknown) => {
        throw new SaveError("저장 실패", { cause: error });
      });
      return { ...term, translation: made.translations[lang] };
    },
    // 다른 이유로 실패했으면 바뀐 게임을 아직 알리지 않았다. 다음 저장도 한 번 거절돼야 한다.
    onError: (error) => {
      if (error instanceof SaveError && roomGameChanged(error.cause))
        setSeenGame(game);
    },
  });

  if (fix.isSuccess)
    return (
      <RoomDialog title={t(title)} close={finish}>
        <p role="status">{t("다음 말부터 이렇게 전해요.")}</p>
        <p className="utterance-fixed">
          <b lang={sourceLang}>{fix.data.sourceText}</b>
          <span aria-hidden="true">→</span>
          <b lang={lang}>{fix.data.translation}</b>
        </p>
        <small>
          {t(languageNames[lang])}{" "}
          {t("통역에만 적용했어요. 방 용어집에서 다시 고칠 수 있어요.")}
        </small>
        <footer className="cr-actions">
          <button type="button" className="cr-primary" onClick={finish}>
            {t("확인")}
          </button>
        </footer>
      </RoomDialog>
    );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (word && meant) fix.mutate({ sourceText: word, meaning: meant });
  }
  return (
    <RoomDialog title={t(title)} close={cancel}>
      <form className="utterance-fix" onSubmit={submit}>
        <Comparison check={check} />
        <fieldset disabled={fix.isPending}>
          <legend>{t("다르게 전달된 말")}</legend>
          {terms.length > 0 && (
            <Choice
              label={t("다르게 전달된 말")}
              name="term"
              soft
              options={[
                ...terms.map((term) => ({
                  value: term.sourceText,
                  text: term.sourceText,
                  lang: sourceLang,
                })),
                { value: other, text: "다른 말" },
              ]}
              value={picked}
              onChange={(next) => {
                if (next === picked) return;
                setPicked(next);
                setMeaning(
                  terms.find((term) => term.sourceText === next)?.meanings[0] ??
                    other,
                );
              }}
            />
          )}
          {picked === other && (
            <input
              aria-label={t("다르게 전달된 말 직접 쓰기")}
              placeholder={t("내가 한 말에서 옮겨 적기")}
              maxLength={100}
              value={typedTerm}
              onChange={(event) => setTypedTerm(event.target.value)}
            />
          )}
        </fieldset>
        <fieldset disabled={fix.isPending}>
          <legend>{t("내가 말한 뜻")}</legend>
          {meanings.length > 0 && (
            <Choice
              label={t("내가 말한 뜻")}
              name="meaning"
              soft
              options={[
                ...meanings.map((text) => ({
                  value: text,
                  text,
                  lang: sourceLang,
                })),
                { value: other, text: "직접 쓰기" },
              ]}
              value={meaning}
              onChange={setMeaning}
            />
          )}
          {meaning === other && (
            <input
              aria-label={t("내가 말한 뜻 직접 쓰기")}
              placeholder={t("예: 체력이 거의 없음")}
              maxLength={200}
              value={typedMeaning}
              onChange={(event) => setTypedMeaning(event.target.value)}
            />
          )}
        </fieldset>
        {fix.isError && (
          <p role="alert">
            {fix.error instanceof SaveError
              ? saveErrorMessage(fix.error.cause)
              : previewErrorMessage(fix.error)}
          </p>
        )}
        <footer className="cr-actions">
          <button type="button" disabled={fix.isPending} onClick={cancel}>
            {t("취소")}
          </button>
          <button
            type="submit"
            className="cr-primary"
            disabled={fix.isPending || !word || !meant}
          >
            {fix.isPending ? t("바꾸는 중") : t("이 뜻으로 바꾸기")}
          </button>
        </footer>
      </form>
    </RoomDialog>
  );
}
