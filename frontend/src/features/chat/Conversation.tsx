import { useLayoutEffect, useRef, useState } from "react";
import {
  CalendarClock,
  Languages,
  MessageCircle,
  Paperclip,
  Send,
  Smile,
  X,
} from "lucide-react";
import { send, useDemo, update, servers, people } from "../../app/store";
import { useScreen } from "../../app/navigation";
import { Avatar } from "../../shared/Avatar";
import { CommandList } from "../agent/CommandList";
import { textRoom } from "./posts";
import { PostActivity, PostEditorButton } from "./Post";
import { General } from "./General";
import { Casual } from "./Casual";

function useChannel() {
  const screen = useScreen(),
    channel = useDemo((s) => s.channel);
  return screen === "chat-casual" ? "잡담" : channel;
}
export function ChatTitle() {
  const channel = useChannel();
  return (
    <div className="ph-t">
      <MessageCircle className="ic" />
      <h1 className="t">{channel}</h1>
    </div>
  );
}
export function Messages({ room }: { room: string }) {
  const list = useDemo((s) => s.messages[room]);
  const end = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (list?.length) end.current?.scrollIntoView?.({ block: "nearest" });
  }, [list]);
  return (
    <>
      {list?.map((m) => (
        <Sent key={m.id} room={room} message={m} />
      ))}
      <div ref={end} />
    </>
  );
}
function Sent({
  room,
  message: m,
}: {
  room: string;
  message: import("../../app/store").Message;
}) {
  const id = room + "/" + m.id;
  const change = useDemo((s) => s.posts[id]);
  if (change?.deleted) return null;
  return (
    <div
      className="my-message"
      data-sender="me"
      data-message={m.id}
      data-post-id={id}
      data-conversation={room}
    >
      <Avatar id="me" size={36} />
      <div>
        <b>도윤</b>
        <time>
          {new Date(m.at).toLocaleTimeString("ko-KR", {
            hour12: false,
            hour: "2-digit",
            minute: "2-digit",
          })}
        </time>
        <p>{change?.edited ?? m.text}</p>
        <PostActivity id={id} />
      </div>
      <PostEditorButton />
    </div>
  );
}
export function ChatFeed() {
  const channel = useChannel(),
    server = useDemo((s) => s.server);
  return (
    <div className="feed-scroll">
      {server !== servers[0] ? (
        <div className="empty-call">{channel}의 첫 메시지를 보내 보세요.</div>
      ) : channel === "일반" ? (
        <General />
      ) : channel === "잡담" ? (
        <Casual />
      ) : (
        <div className="empty-call">{channel}의 첫 메시지를 보내 보세요.</div>
      )}
      <Messages room={textRoom(server, channel)} />
    </div>
  );
}
function Write({
  room,
  voice = false,
  label,
}: {
  room: string;
  voice?: boolean;
  label?: string;
}) {
  const value = useDemo((s) => s.drafts[room] ?? "");
  const screen = useScreen();
  const input = useRef<HTMLInputElement>(null);
  const [showCommands, setShowCommands] = useState(
    screen === "slash" && !voice,
  );
  function hideCommands() {
    setShowCommands(false);
    input.current?.focus();
  }
  const [emoji, setEmoji] = useState(false);
  function set(text: string) {
    update((s) => ({ drafts: { ...s.drafts, [room]: text } }));
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (value.trim()) {
          send(room, value.trim());
          setShowCommands(false);
          set("");
          setEmoji(false);
        }
      }}
    >
      <div className="wr">
        {!voice && (
          <button
            type="button"
            className="ib"
            data-go="upload"
            aria-label="파일 첨부"
          >
            <Paperclip className="ic" />
          </button>
        )}
        <input
          ref={input}
          name="message"
          className="rev-write"
          aria-label="메시지"
          maxLength={1000}
          placeholder={
            (voice ? "" : label + "에 ") + "메시지 보내기 · / AI 명령"
          }
          value={value}
          onChange={(e) => {
            set(e.target.value);
            setShowCommands(e.target.value.startsWith("/"));
            setEmoji(false);
          }}
        />
        {!voice && (
          <>
            <button
              type="button"
              className="ib"
              aria-label="이모지"
              onClick={() => {
                setShowCommands(false);
                setEmoji(!emoji);
              }}
            >
              <Smile className="ic" />
            </button>
            <button
              type="button"
              className="ib"
              data-go="schedule"
              aria-label="예약 전송"
            >
              <CalendarClock className="ic" />
            </button>
          </>
        )}
        <button className="snd" aria-label="보내기" disabled={!value.trim()}>
          <Send className="ic" />
          {!voice && <span>보내기</span>}
        </button>
        {emoji && (
          <div className="composer-popup">
            {["👍", "❤️", "🔥", "😂", "🙌"].map((item) => (
              <button
                type="button"
                key={item}
                onClick={() => {
                  set(value + item);
                  setEmoji(false);
                }}
              >
                {item}
              </button>
            ))}
          </div>
        )}
        {showCommands && (
          <CommandList
            query={value.startsWith("/") ? value : ""}
            select={(command) => {
              set(command);
              hideCommands();
            }}
            close={hideCommands}
          />
        )}
      </div>
    </form>
  );
}
export function Composer({
  kind,
}: {
  kind: "dm" | "thread" | "text" | "group";
}) {
  const channel = useChannel(),
    { server, thread, peer } = useDemo();
  const label =
    kind === "group"
      ? "주말 스쿼드"
      : kind === "dm"
        ? people[peer][0]
        : kind === "thread"
          ? "답글"
          : channel;
  const room =
    kind === "group"
      ? "group/weekend"
      : kind === "dm"
        ? "dm/" + peer
        : kind === "thread"
          ? "thread/" + (thread?.id ?? textRoom(server, channel) + "/row6")
          : textRoom(server, channel);
  return (
    <div className="cb">
      <Write room={room} label={label} />
      <p className="cb-n">
        <Languages className="ic" />
        <span>한국어로 쓰면 영어, 일본어, 중국어로 번역되어 보입니다.</span>
      </p>
    </div>
  );
}
export function PrivateChat() {
  const peer = useDemo((s) => s.peer);
  const key = "dm/" + peer;
  return (
    <aside className="rev-sidechat private-chat">
      <header>
        <h2 className="t">{people[peer][0]} 채팅</h2>
        <button className="sy-icon" data-ui="room-chat" aria-label="채팅 닫기">
          <X className="ic" />
        </button>
      </header>
      <div className="side-scroll">
        <Messages room={key} />
      </div>
      <Write room={key} voice />
    </aside>
  );
}
export function SideChat() {
  const room = useDemo((s) => s.rooms.find((r) => r.id === s.current)),
    key = "voice/" + room?.id;
  return (
    <aside className="rev-sidechat">
      <header>
        <h2 className="t">{room?.name} 채팅</h2>
        <button className="sy-icon" data-ui="room-chat" aria-label="채팅 닫기">
          <X className="ic" />
        </button>
      </header>
      <div className="side-scroll">
        {room?.id === 4 && (
          <div className="my-message rev-message">
            <Avatar id="alex" size={32} />
            <div>
              <b>Alex</b>
              <time>21:01</time>
              <button className="rev-original">원문</button>
              <p>다음 판도 같이 할까요?</p>
              <span className="ox rev-source">Want to play another round?</span>
            </div>
          </div>
        )}
        <Messages room={key} />
      </div>
      <Write room={key} voice />
    </aside>
  );
}
