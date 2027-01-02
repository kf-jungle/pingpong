import { useDisplay } from "../../shared/display/language";
import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { languageNames } from "../glossary/termList";
import { langSchema } from "../room/roomSchemas";
import { answerAgentConfirm, useRoomSession } from "../room/roomSession";
import "./agentReply.css";

const SHOW_MS = 6000;
// 서버는 10초 뒤에 질문을 끝내고 알린다. 그 알림을 놓쳐도 질문이 계속 남지 않게 한다.
const ASK_MS = 12000;

/** 음성 명령의 질문과 결과를 명령한 사람에게만 잠깐 보여 준다. */
export function AgentReplyNotice() {
  const { t } = useDisplay();
  const reply = useRoomSession((s) => s.agentReply);
  const [hidden, setHidden] = useState(reply);
  useEffect(() => {
    if (!reply) return;
    const timer = setTimeout(
      () => setHidden(reply),
      reply.state === "clarifying" ? ASK_MS : SHOW_MS,
    );
    return () => clearTimeout(timer);
  }, [reply]);
  const text = reply !== hidden && reply?.text;

  const asked = useRoomSession((s) => s.agentConfirm);
  const [hiddenId, setHiddenId] = useState<string>();
  const { commandId, answered } = asked ?? {};
  useEffect(() => {
    if (!commandId) return;
    const timer = setTimeout(() => setHiddenId(commandId), ASK_MS);
    return () => clearTimeout(timer);
  }, [commandId, answered]);
  const confirm = asked?.commandId === hiddenId ? null : asked;
  return (
    <div className="agent-reply-area">
      {confirm && <TermConfirm confirm={confirm} />}
      {/* 화면 낭독기가 나중에 들어온 글을 읽도록 자리는 늘 둔다. */}
      <div role="status">
        {text && (
          <p className="agent-reply">
            <Bot size={18} aria-hidden="true" />
            {text}
          </p>
        )}
        {confirm && !confirm.answered && (
          <span className="sr-only">{t("용어를 바꿀지 확인해 주세요.")}</span>
        )}
      </div>
    </div>
  );
}

/** 말로 바꾸려는 용어를 저장해도 되는지 묻는다. “응”이라고 말해도 된다. */
function TermConfirm({
  confirm,
}: {
  confirm: NonNullable<
    ReturnType<typeof useRoomSession.getState>["agentConfirm"]
  >;
}) {
  const { t } = useDisplay();
  const { commandId, sourceText, oldMeaning, newMeaning, translations } =
    confirm;
  return (
    <section className="agent-confirm" aria-label={t("용어 바꾸기 확인")}>
      <p className="agent-confirm-term">
        <b>{sourceText}</b>
        <span aria-hidden="true">→</span>
        <span className="sr-only">{t("의 뜻을")} </span>
        <b>{newMeaning}</b>
      </p>
      {oldMeaning && (
        <p>
          {t("지금 뜻:")} {oldMeaning}
        </p>
      )}
      {translations ? (
        <dl>
          {langSchema.options
            .filter((lang) => translations[lang])
            .map((lang) => (
              <div key={lang}>
                <dt>{t(languageNames[lang])}</dt>
                <dd lang={lang}>{translations[lang]}</dd>
              </div>
            ))}
        </dl>
      ) : (
        <p>{t("번역을 만들고 있어요.")}</p>
      )}
      <div className="agent-confirm-actions">
        <button
          type="button"
          disabled={confirm.answered}
          onClick={() => answerAgentConfirm(commandId, false)}
        >
          {t("그대로 두기")}
        </button>
        <button
          type="button"
          className="agent-confirm-yes"
          disabled={confirm.answered}
          onClick={() => answerAgentConfirm(commandId, true)}
        >
          {t("이 방에서 쓰기")}
        </button>
      </div>
    </section>
  );
}
