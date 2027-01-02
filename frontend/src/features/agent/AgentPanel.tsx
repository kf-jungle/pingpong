import { useDisplay } from "../../shared/display/language";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useIsMutating } from "@tanstack/react-query";
import { ArrowUp, Bot, Lock, X } from "lucide-react";
import { aiLimitNotice } from "../../shared/api/aiLimit";
import { ApiError } from "../../shared/api/client";
import { useMember } from "../account/account";
import type { Member } from "../account/accountApi";
import { AiConsentDialog } from "../account/AiConsentDialog";
import { Capacity, Choice } from "../room/formFields";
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
  canCreateNow,
  draftEntryForm,
  filledDraft,
  partySize,
  roomDraftSchema,
  type RoomDraft,
} from "../room/roomDraft";
import { ElsewhereCheck } from "../room/RoomRecovery";
import { openQuestion, useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import { entryKey, useRoomEntry } from "../room/useRoomEntry";
import { commandLimit, isSlash, sendCommand } from "./agentApi";
import { setTurn, useAgentWindow, type Turn } from "./agentWindow";
import { ConfirmCard } from "./ConfirmCard";
import { SlashList } from "./SlashList";
import { useSlashList } from "./slashCommands";
import "./agentPanel.css";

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
  const [visibility, setVisibility] = useState(filledDraft(draft).visibility);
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
    if (!canCreateNow(member)) return prepare();
    submitting.current = true;
    // 방이 만들어지면 홈이 그 방으로 옮긴다. 아래 콜백은 카드가 사라지면 불리지 않아, 다른 화면으로 간 사람을 다시 데려오지 않는다.
    enter.mutate(
      { form: draftEntryForm(settings, member), unconfirmed: false },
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
        {nameError && <p className="ai-error">{t(nameError)}</p>}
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

/** 방 밖에서 적은 글의 결과. 지금은 방 초안만 만든다. */
function HomeAnswer({
  turn,
  member,
  entering,
  retry,
}: {
  turn: Turn;
  member: Member;
  entering: boolean;
  retry: () => void;
}) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  if (turn.status === "waiting")
    return (
      <div className="ai-bubble">
        <p role="status">{t("방 초안을 만들고 있어요.")}</p>
        <div className="ai-skeleton" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
    );
  const reply = turn.status === "answered" ? turn.reply : null;
  const draft =
    reply?.name === "create_room" &&
    roomDraftSchema.safeParse(reply.values).data;
  if (draft)
    return (
      <DraftCard
        key={reply.commandId}
        draft={draft}
        member={member}
        entering={entering}
      />
    );
  // 적은 글을 고쳐야 하는 까닭은 서버가 알려 준 대로 보여 준다.
  if (
    reply?.text &&
    (reply.code === "COMMAND_NOT_FOUND" || reply.code === "INVALID_REQUEST")
  )
    return (
      <div className="ai-bubble">
        <p role="status">{reply.text}</p>
      </div>
    );
  const limited = reply?.code === "AI_LIMIT_REACHED";
  return (
    <div className="ai-bubble">
      <p role="alert">
        {limited
          ? t("{0} 내일 다시 쓸 수 있어요.", t(aiLimitNotice))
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
        {!limited && (
          <button type="button" className="ai-primary" onClick={retry}>
            {t("다시 시도")}
          </button>
        )}
      </div>
    </div>
  );
}

/** 방 안에서 낸 명령의 질문과 결과. 말로 낸 명령의 것도 함께 나온다. */
function RoomTalk({
  turn,
  retry,
  intro,
}: {
  turn: Turn | null;
  retry: () => void;
  intro: ReactNode;
}) {
  const { t } = useDisplay();
  const end = useRef<HTMLDivElement>(null);
  const latest = useRoomSession((s) => s.agentReply);
  const confirm = useRoomSession((s) => s.agentConfirm);
  // 창을 열기 전에 끝난 명령의 결과는 다시 꺼내지 않는다.
  const [old] = useState(() =>
    latest?.state === "clarifying" ? null : latest,
  );
  const mine = turn?.status === "answered" ? turn.reply : null;
  // 질문은 방의 상태만 믿는다. 늦게 온 응답의 질문은 이미 답을 받았을 수 있다.
  const mineIsQuestion =
    mine?.state === "needs_confirm" || mine?.state === "clarifying";
  // 보내지 못한 글 옆에 앞 명령의 결과가 남으면 그 글의 답처럼 보인다.
  const seen = turn?.status === "unsent" ? turn.before : old;
  const reply =
    turn?.status === "waiting"
      ? null
      : latest && latest !== seen
        ? latest
        : mineIsQuestion
          ? null
          : mine;
  const asked = turn?.status === "waiting" ? null : confirm;
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "nearest" });
  }, [turn, reply, asked]);
  const ids = [reply?.commandId, asked?.commandId];
  return (
    <>
      {turn && (!mine || ids.includes(mine.commandId)) ? (
        <p className="ai-mine">{turn.text}</p>
      ) : (
        !reply && !asked && intro
      )}
      <div ref={end} className="ai-answers">
        {/* 화면 낭독기가 나중에 들어온 글을 읽도록 자리는 늘 둔다. */}
        <div role="status">
          {turn?.status === "waiting" ? (
            <div className="ai-bubble">
              <p>{t("처리하고 있어요.")}</p>
            </div>
          ) : (
            reply && (
              <div className="ai-bubble">
                <p>{t(reply.text ?? "시간이 지나 취소했어요.")}</p>
              </div>
            )
          )}
        </div>
        {turn?.status === "unsent" && (
          <div className="ai-bubble">
            <p role="alert">{t("보내지 못했어요.")}</p>
            <div className="ai-choices">
              <button type="button" className="ai-primary" onClick={retry}>
                {t("다시 시도")}
              </button>
            </div>
          </div>
        )}
        {asked && <ConfirmCard confirm={asked} />}
      </div>
    </>
  );
}

const places = {
  home: {
    title: "어떤 방을 만들까요?",
    hint: "게임과 인원을 편하게 적어 주세요. 초안을 보여 드리고, 확인한 뒤에 만들어요.",
    examples: ["바람칼 4/5 아무나", "배그 스쿼드 한 명", "아섭 발로 듀오 구함"],
    label: "만들고 싶은 방",
    placeholder: "만들고 싶은 방을 적어 주세요",
  },
  room: {
    title: "무엇을 할까요?",
    hint: null,
    examples: [
      "영어로 들을래",
      "개피는 체력이 거의 없다는 뜻이야",
      "배그 듀오 방 만들어 줘",
    ],
    label: "AI에게 보낼 글",
    placeholder: "하고 싶은 일이나 /명령을 적어 주세요",
  },
};

/** 하고 싶은 것을 글로 적는 AI 창. 방 안에서는 명령을, 방 밖에서는 방 만들기를 맡긴다. */
export function AgentPanel({ id, close }: { id: string; close: () => void }) {
  const { t, locale } = useDisplay();
  const member = useMember();
  const inRoom = useSession((s) => !!s.current);
  const turn = useAgentWindow((s) => s.turn);
  const place = places[inRoom ? "room" : "home"];
  const [text, setText] = useState("");
  const slash = useSlashList(text, setText, locale);
  // 동의를 기다리는 문장. 동의하기 전에는 서버로 보내지 않는다.
  const [unsent, setUnsent] = useState<string | null>(null);
  const [declined, setDeclined] = useState<Turn | null>(null);
  const refused =
    !inRoom &&
    turn?.status === "answered" &&
    turn.reply.code === "CONSENT_REQUIRED" &&
    turn !== declined
      ? turn.text
      : null;
  const asking = unsent ?? refused;
  const input = useRef<HTMLInputElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  // 방을 만드는 중에 새 초안을 받으면 어느 방이 만들어지는지 알 수 없다.
  const entering = useIsMutating({ mutationKey: entryKey }) > 0;
  const busy = entering || turn?.status === "waiting";

  useEffect(() => input.current?.focus(), []);
  // 낮은 창에서도 초안의 만들기 버튼까지 보이게 한다.
  useEffect(() => {
    answer.current?.scrollIntoView?.({ block: "nearest" });
  }, [turn]);

  function ask(sentence: string) {
    // `/` 명령은 대부분 AI를 쓰지 않는다. 동의가 필요한 명령이면 서버가 알려 준다.
    if (inRoom || isSlash(sentence) || member?.aiProcessing === true)
      void send(sentence, isSlash(sentence) ? null : openQuestion());
    else setUnsent(sentence);
  }

  async function send(
    sentence: string,
    commandId: string | null,
    eventId: string = crypto.randomUUID(),
  ) {
    // 다시 시도하는 동안 새로 적던 글은 지우지 않는다.
    setText((now) => (now.trim() === sentence ? "" : now));
    const sent = { text: sentence, eventId, commandId };
    const waiting: Turn = { ...sent, status: "waiting" };
    setTurn(waiting);
    // 창을 닫았거나 방을 옮겼으면 늦게 온 결과를 보여 주지 않는다.
    const current = () => useAgentWindow.getState().turn === waiting;
    const before = useRoomSession.getState();
    try {
      const reply = await sendCommand(sentence, { commandId, eventId });
      if (current()) setTurn({ ...sent, status: "answered", reply });
    } catch {
      if (!current()) return;
      const now = useRoomSession.getState();
      // 응답만 끊기고 결과는 WebSocket으로 이미 왔으면, 실행한 명령을 보내지 못했다고 하지 않는다.
      // 앞 질문이 끝났다는 알림은 이 글의 결과가 아니다.
      const replied =
        now.agentReply !== before.agentReply &&
        now.agentReply &&
        now.agentReply.code !== "CONFIRM_EXPIRED";
      const asked =
        now.agentConfirm &&
        now.agentConfirm.commandId !== before.agentConfirm?.commandId;
      if (replied || asked) useAgentWindow.setState({ turn: null });
      else setTurn({ ...sent, status: "unsent", before: before.agentReply });
    }
  }

  function retry() {
    if (!turn) return;
    // 보내졌는지 모르는 글만 같은 요청으로 다시 보낸다. 답을 받은 글은 새로 처리해야 한다.
    if (turn.status === "unsent" && (inRoom || member?.aiProcessing === true))
      void send(turn.text, turn.commandId, turn.eventId);
    else ask(turn.text);
  }

  const intro = (
    <div className="ai-intro">
      <h3>{t(place.title)}</h3>
      {place.hint && <p>{t(place.hint)}</p>}
      {place.examples.map((example) => (
        <button
          key={example}
          type="button"
          onClick={() => {
            setText(t(example));
            input.current?.focus();
          }}
        >
          {t(example)}
        </button>
      ))}
    </div>
  );
  return (
    <aside
      className="ai-panel"
      id={id}
      aria-label="PingPong AI"
      onKeyDown={(event) => {
        // 한글이나 일본어를 조합하던 중의 Esc는 조합만 취소한다.
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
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
        {inRoom ? (
          <RoomTalk turn={turn} retry={retry} intro={intro} />
        ) : turn && member ? (
          <>
            <p className="ai-mine">{turn.text}</p>
            <div ref={answer}>
              <HomeAnswer
                turn={turn}
                member={member}
                entering={entering}
                retry={retry}
              />
            </div>
          </>
        ) : (
          intro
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
        <SlashList {...slash.popup} />
        <input
          ref={input}
          aria-label={t(place.label)}
          value={text}
          maxLength={commandLimit}
          placeholder={
            !inRoom &&
            turn?.status === "answered" &&
            turn.reply.name === "create_room"
              ? t("다시 적으면 새 초안을 만들어요")
              : t(place.placeholder)
          }
          autoComplete="off"
          aria-autocomplete="list"
          {...slash.inputProps}
          onKeyDown={slash.onKeyDown}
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
      {asking !== null && (
        <AiConsentDialog
          close={() => {
            setUnsent(null);
            setDeclined(turn);
          }}
          onAgreed={() => {
            setUnsent(null);
            void send(asking, null);
          }}
        />
      )}
    </aside>
  );
}
