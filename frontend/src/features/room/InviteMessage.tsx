import { useDisplay } from "../../shared/display/language";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { aiLimitNotice, aiLimitReached } from "../../shared/api/aiLimit";
import { Choice, LanguageChoice } from "./formFields";
import {
  createInviteMessage,
  type InviteTone,
  type RoomSession,
} from "./roomApi";
import { langSchema } from "./roomSchemas";
import { refreshRoomSession, roomAccessError } from "./roomSession";
import { savedLanguages } from "./savedLanguages";

const storageKey = "pingpong:room:invite-message";
const choiceSchema = z.object({
  lang: langSchema,
  tone: z.enum(["friendly", "plain"]),
});
type MessageChoice = z.infer<typeof choiceSchema>;

const tones: { value: InviteTone; text: string }[] = [
  { value: "friendly", text: "친근하게" },
  { value: "plain", text: "담백하게" },
];

function savedChoice(): MessageChoice {
  try {
    const saved = choiceSchema.safeParse(
      JSON.parse(localStorage.getItem(storageKey) ?? "null"),
    );
    if (saved.success) return saved.data;
  } catch {
    // 저장소가 막혔거나 값이 깨졌으면 처음 여는 것과 같게 시작한다.
  }
  return { lang: savedLanguages().speakLang, tone: "friendly" };
}

/** 링크와 함께 보낼 한 줄 문구. 누를 때만 AI에 요청하고, 링크는 AI에 보내지 않는다. */
export function InviteMessage({
  session,
  link,
}: {
  session: RoomSession;
  /** 코드를 새로 받는 동안은 비어 있다. */
  link: string;
}) {
  const { t } = useDisplay();
  const [choice, setChoice] = useState(savedChoice);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<
    "idle" | "waiting" | "failed" | "limited"
  >("idle");
  const content = `${text}\n${link}`;
  const [copied, setCopied] = useState({ content: "", notice: "" });
  // 문구나 링크가 바뀌면 전에 복사한 내용과 달라지므로 안내도 거둔다.
  const notice = copied.content === content ? copied.notice : "";
  const request = useRef<AbortController>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const waiting = status === "waiting";
  useEffect(() => () => request.current?.abort(), []);

  function choose(next: MessageChoice) {
    if (next.lang === choice.lang && next.tone === choice.tone) return;
    // 고른 언어나 말투와 다른 문구가 남아 잘못 복사되지 않게 지운다.
    request.current?.abort();
    setChoice(next);
    setText("");
    setStatus("idle");
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // 다음에 다시 고르면 되므로 문구 만들기는 계속한다.
    }
  }

  async function create() {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setStatus("waiting");
    try {
      const created = await createInviteMessage(
        session,
        choice.lang,
        choice.tone,
        current.signal,
      );
      if (current.signal.aborted) return;
      setText(created);
      setStatus("idle");
    } catch (error) {
      if (current.signal.aborted) return;
      setStatus(aiLimitReached(error) ? "limited" : "failed");
      // 입장 정보가 만료됐으면 방을 다시 확인해 재입장 안내로 넘긴다.
      if (roomAccessError(error)) void refreshRoomSession();
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopied({ content, notice: "초대 문구와 링크를 복사했어요." });
    } catch {
      // 복사하는 사이 문구가 바뀌었으면 새 문구를 대신 고르지 않는다.
      if (message.current?.textContent === text)
        window.getSelection()?.selectAllChildren(message.current);
      setCopied({
        content,
        notice: "선택한 문구를 직접 복사해 주세요. 링크는 위에 있어요.",
      });
    }
  }

  return (
    <div className="cr-message" role="group" aria-label={t("초대 문구")}>
      <b>{t("초대 문구")}</b>
      <LanguageChoice
        soft
        label={t("문구 언어")}
        name="invite_lang"
        value={choice.lang}
        onChange={(lang) => choose({ ...choice, lang })}
      />
      <Choice
        soft
        label={t("문구 말투")}
        name="invite_tone"
        value={choice.tone}
        options={tones}
        onChange={(tone) => choose({ ...choice, tone })}
      />
      {text && (
        <p className="cr-message-text" lang={choice.lang} ref={message}>
          {text}
        </p>
      )}
      <div className="cr-message-actions">
        <button type="button" disabled={waiting} onClick={() => void create()}>
          {waiting
            ? t("만드는 중…")
            : text
              ? t("다시 만들기")
              : t("문구 만들기")}
        </button>
        {text && (
          <button
            type="button"
            className="cr-primary"
            disabled={waiting || !link}
            onClick={() => void copy()}
          >
            {t("문구 복사")}
          </button>
        )}
      </div>
      {(status === "failed" || status === "limited") && (
        <p role="alert">
          {status === "limited" ? aiLimitNotice : t("문구를 만들지 못했어요.")}{" "}
          {t("초대 링크는 그대로 보낼 수 있어요.")}
        </p>
      )}
      {notice && <small role="status">{t(notice)}</small>}
    </div>
  );
}
