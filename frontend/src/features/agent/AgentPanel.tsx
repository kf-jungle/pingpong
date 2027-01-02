import { useDisplay } from "../../shared/display/language";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useIsMutating } from "@tanstack/react-query";
import { ArrowUp, Bot, Lock, X } from "lucide-react";
import { aiLimitNotice, aiLimitReached } from "../../shared/api/aiLimit";
import { ApiError } from "../../shared/api/client";
import {
  currentMember,
  noteLoginRequired,
  setMember,
} from "../account/account";
import type { Member } from "../account/accountApi";
import { AiConsentDialog } from "../account/AiConsentDialog";
import { Capacity, Choice } from "../room/formFields";
import { needsConfirmation } from "../room/entryWarning";
import {
  entryOutcomeUnknown,
  gameMaps,
  games,
  inRoomElsewhere,
  nameLengthError,
  roomEntryError,
  roomNameLimit,
} from "../room/roomApi";
import {
  draftRoom,
  partySize,
  type RoomDraft,
  type Visibility,
} from "../room/roomDraft";
import { savedLanguages } from "../room/savedLanguages";
import { ElsewhereCheck } from "../room/RoomRecovery";
import { entryKey, useRoomEntry } from "../room/useRoomEntry";
import "./agentPanel.css";

const examples = [
  "바람칼 4/5 아무나",
  "배그 스쿼드 한 명",
  "아섭 발로 듀오 구함",
];
const maxSentence = 200;

type Turn = { text: string } & (
  | { status: "waiting" | "failed" | "limited" }
  | { status: "draft"; draft: RoomDraft }
);

/** 문장에 적지 않아 기본값으로 채운 칸. 칸 순서는 그대로 두고 상자만 씌운다. */
function Unsaid({ children }: { children: ReactNode }) {
  const { t } = useDisplay();
  const id = useId();
  return (
    <div className="ai-unsaid" role="group" aria-labelledby={id}>
      <b id={id}>{t("안 적은 항목")}</b>
      {children}
    </div>
  );
}

function DraftCard({
  draft,
  member,
  entering,
}: {
  draft: RoomDraft;
  member: Member;
  entering: boolean;
}) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const enter = useRoomEntry();
  const submitting = useRef(false);
  const busy = entering || enter.isPending;
  const [name, setName] = useState(draft.name);
  const [game, setGame] = useState(draft.game);
  const [map, setMap] = useState(draft.map);
  // 고르기 전까지는 비워 두고 게임의 파티 인원을 따라간다.
  const [chosenCapacity, setCapacity] = useState(draft.capacity);
  const [visibility, setVisibility] = useState<Visibility>(
    draft.visibility ?? "private",
  );
  const capacity = chosenCapacity ?? partySize(game);
  const maps = (game && gameMaps[game]) ?? {};
  const nameError = name.trim()
    ? nameLengthError(name, roomNameLimit)
    : "방 이름을 입력해 주세요.";

  function create() {
    if (!game || nameError || busy || submitting.current) return;
    const settings = { name: name.trim(), game, map, capacity, visibility };
    // 동의나 이전 요청 확인이 필요하면 이미 그 일을 하는 방 만들기 창에 설정을 채워 넘긴다.
    const prepare = () =>
      void navigate("/rooms/new", { state: { guest: true, draft: settings } });
    if (member.aiProcessing !== true || needsConfirmation("create"))
      return prepare();
    const saved = savedLanguages();
    const form = new FormData();
    form.set("room", settings.name);
    form.set("game", game);
    if (map) form.set("map", map);
    form.set("capacity", String(capacity));
    form.set("visibility", visibility);
    form.set("nickname", member.nickname);
    form.set("speak_lang", member.speakLang ?? saved.speakLang);
    form.set("listen_lang", member.listenLang ?? saved.listenLang);
    form.set("terms_accepted", "on");
    form.set("ai_processing", "on");
    submitting.current = true;
    // 방이 만들어지면 홈이 그 방으로 옮긴다. 아래 콜백은 카드가 사라지면 불리지 않아, 다른 화면으로 간 사람을 다시 데려오지 않는다.
    enter.mutate(
      { form, unconfirmed: false },
      {
        onError(error) {
          submitting.current = false;
          if (
            entryOutcomeUnknown(error) ||
            (error instanceof ApiError && error.code === "CONSENT_REQUIRED")
          )
            prepare();
        },
      },
    );
  }

  const seats = <Capacity value={capacity} onChange={setCapacity} />;
  const audience = (
    <div className="ai-row">
      <span>{t("공개 범위")}</span>
      <Choice
        soft
        label={t("공개 범위")}
        name="visibility"
        value={visibility}
        onChange={setVisibility}
        options={[
          { value: "private", text: "비공개 · 초대만" },
          { value: "public", text: "공개" },
        ]}
      />
    </div>
  );
  return (
    <form
      className="ai-bubble"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        create();
      }}
    >
      <p role="status">
        {game ? t("이렇게 만들까요?") : t("게임을 골라 주세요.")}
      </p>
      <fieldset disabled={busy}>
        <legend className="sr-only">{t("방 초안")}</legend>
        <label className="ai-row">
          {t("방 이름")}
          <input
            value={name}
            aria-invalid={!!nameError}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {nameError && <p className="ai-error">{nameError}</p>}
        <label className="ai-row">
          {t("게임")}
          <select
            required
            value={game ?? ""}
            onChange={(event) => {
              setGame(event.target.value as RoomDraft["game"]);
              setMap(null);
            }}
          >
            {!game && (
              <option value="" disabled>
                {t("게임 선택")}
              </option>
            )}
            {Object.entries(games).map(([key, title]) => (
              <option key={key} value={key}>
                {t(title)}
              </option>
            ))}
          </select>
        </label>
        {draft.map && game === draft.game && (
          <label className="ai-row">
            {t("맵")}
            <select
              value={map ?? ""}
              onChange={(event) => setMap(event.target.value || null)}
            >
              <option value="">{t("선택 안 함")}</option>
              {Object.entries(maps).map(([key, title]) => (
                <option key={key} value={key}>
                  {t(title)}
                </option>
              ))}
            </select>
          </label>
        )}
        {draft.capacity === null && draft.visibility === null ? (
          <Unsaid>
            {seats}
            {audience}
          </Unsaid>
        ) : (
          <>
            {draft.capacity === null ? <Unsaid>{seats}</Unsaid> : seats}
            {draft.visibility === null ? <Unsaid>{audience}</Unsaid> : audience}
          </>
        )}
      </fieldset>
      {enter.isError && (
        <p className="ai-error" role="alert">
          {t(roomEntryError(enter.error))}
        </p>
      )}
      {inRoomElsewhere(enter.error) && (
        <ElsewhereCheck onLeft={() => enter.reset()} />
      )}
      <button
        type="submit"
        className="ai-primary"
        disabled={!game || !!nameError || busy}
      >
        {enter.isPending ? t("만드는 중…") : t("이대로 방 만들기")}
      </button>
    </form>
  );
}

/** 하고 싶은 것을 문장으로 적으면 확인할 초안을 보여 주는 AI 창. 지금은 방 만들기만 안다. */
export function AgentPanel({
  id,
  member,
  close,
}: {
  id: string;
  member: Member;
  close: () => void;
}) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [turn, setTurn] = useState<Turn | null>(null);
  // 동의를 기다리는 문장. 동의하기 전에는 서버로 보내지 않는다.
  const [unsent, setUnsent] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController>(null);
  // 방을 만드는 중에 새 초안을 받으면 어느 방이 만들어지는지 알 수 없다.
  const entering = useIsMutating({ mutationKey: entryKey }) > 0;
  const busy = entering || turn?.status === "waiting";

  useEffect(() => {
    input.current?.focus();
    return () => request.current?.abort();
  }, []);
  // 낮은 창에서도 초안의 만들기 버튼까지 보이게 한다.
  useEffect(() => {
    answer.current?.scrollIntoView?.({ block: "nearest" });
  }, [turn]);

  function ask(sentence: string) {
    if (member.aiProcessing === true) void send(sentence);
    else setUnsent(sentence);
  }

  async function send(sentence: string) {
    // 다시 시도하는 동안 새로 적던 글은 지우지 않는다.
    setText((now) => (now.trim() === sentence ? "" : now));
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    setTurn({ text: sentence, status: "waiting" });
    try {
      const draft = await draftRoom(sentence, current.signal);
      if (current.signal.aborted) return;
      setTurn({ text: sentence, status: "draft", draft });
    } catch (error) {
      if (current.signal.aborted) return;
      noteLoginRequired(error);
      setTurn({
        text: sentence,
        status: aiLimitReached(error) ? "limited" : "failed",
      });
      const now = currentMember();
      if (
        now &&
        error instanceof ApiError &&
        error.code === "CONSENT_REQUIRED"
      ) {
        // 다른 기기에서 동의를 껐다. 보낸 문장은 화면에 둔 채 다시 묻는다.
        setMember({ ...now, aiProcessing: false });
        setUnsent(sentence);
      }
    }
  }

  return (
    <aside
      className="ai-panel"
      id={id}
      aria-label="PingPong AI"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <header>
        <Bot size={20} aria-hidden="true" />
        <h2>PingPong AI</h2>
        <button
          type="button"
          aria-label={t("PingPong AI 닫기")}
          onClick={close}
        >
          <X size={19} aria-hidden="true" />
        </button>
        <p>
          <Lock size={13} aria-hidden="true" />
          {t("나에게만 보여요")}
        </p>
      </header>
      <div className="ai-talk">
        {!turn ? (
          <div className="ai-intro">
            <h3>{t("어떤 방을 만들까요?")}</h3>
            <p>
              {t(
                "게임과 인원을 편하게 적어 주세요. 초안을 보여 드리고, 확인한 뒤에 만들어요.",
              )}
            </p>
            {examples.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setText(example);
                  input.current?.focus();
                }}
              >
                {example}
              </button>
            ))}
          </div>
        ) : (
          <>
            <p className="ai-mine">{turn.text}</p>
            <div ref={answer}>
              {turn.status === "draft" ? (
                <DraftCard
                  draft={turn.draft}
                  member={member}
                  entering={entering}
                />
              ) : turn.status === "waiting" ? (
                <div className="ai-bubble">
                  <p role="status">{t("방 초안을 만들고 있어요.")}</p>
                  <div className="ai-skeleton" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              ) : (
                <div className="ai-bubble">
                  <p role="alert">
                    {turn.status === "limited"
                      ? t("{0} 내일 다시 쓸 수 있어요.", aiLimitNotice)
                      : t("초안을 만들지 못했어요.")}
                  </p>
                  <div className="ai-choices">
                    <button
                      type="button"
                      onClick={() =>
                        void navigate("/rooms/new", { state: { guest: true } })
                      }
                    >
                      {t("직접 만들기")}
                    </button>
                    {turn.status === "failed" && (
                      <button
                        type="button"
                        className="ai-primary"
                        onClick={() => ask(turn.text)}
                      >
                        {t("다시 시도")}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      <form
        className="ai-input"
        onSubmit={(event) => {
          event.preventDefault();
          const sentence = text.trim();
          if (!sentence || busy) return;
          ask(sentence);
        }}
      >
        <input
          ref={input}
          aria-label={t("만들고 싶은 방")}
          value={text}
          maxLength={maxSentence}
          placeholder={
            turn?.status === "draft"
              ? t("다시 적으면 새 초안을 만들어요")
              : t("만들고 싶은 방을 적어 주세요")
          }
          onChange={(event) => setText(event.target.value)}
        />
        <button
          type="submit"
          aria-label={t("보내기")}
          disabled={!text.trim() || busy}
        >
          <ArrowUp size={18} aria-hidden="true" />
        </button>
      </form>
      {unsent !== null && (
        <AiConsentDialog
          close={() => setUnsent(null)}
          onAgreed={() => {
            setUnsent(null);
            void send(unsent);
          }}
        />
      )}
    </aside>
  );
}
