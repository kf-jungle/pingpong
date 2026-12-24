import { useEffect, useRef, useState } from "react";
import { CommandList } from "./CommandList";
import { Mic, Send, Settings, X } from "lucide-react";
import {
  people,
  read,
  setMix,
  update,
  useDemo,
  type ParticipantId,
} from "../../app/store";
import { useGo } from "../../app/navigation";

export function Agent() {
  const query = useDemo((s) => s.commandQuery);
  function setQuery(commandQuery: string | null) {
    update({ commandQuery });
  }
  function select(text: string) {
    setListening(false);
    setQuery(null);
    update({ command: text });
    input.current?.focus();
  }
  const { agent, command } = useDemo();
  const [answer, setAnswer] = useState(
    "팀원 음량을 바꾸거나 파티 초대를 도와드릴게요.",
  );
  const [listening, setListening] = useState(false);
  const [last, setLast] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const go = useGo();
  useEffect(() => {
    if (agent) input.current?.focus();
  }, [agent]);
  useEffect(() => {
    if (!listening || !agent) return;
    const timer = setTimeout(() => {
      setListening(false);
      update({ command: "/음량 Alex 70" });
    }, 1500);
    return () => clearTimeout(timer);
  }, [listening, agent]);
  function execute() {
    const text = command.trim();
    if (!text) return;
    setQuery(null);
    setLast(text);
    update({ command: "" });
    const id = read()
      .rooms.find((r) => r.id === read().current)
      ?.members.find(
        (p) =>
          p !== "me" && text.toLowerCase().includes(people[p][0].toLowerCase()),
      ) as ParticipantId | undefined;
    if (/음량|뮤트|통역|번역음|원음/.test(text)) {
      if (!id) {
        setAnswer(
          "어느 팀원의 설정을 바꿀까요? 이름과 함께 다시 입력해 주세요.",
        );
        return;
      }
      if (text.includes("음량")) {
        const n = text.match(/[0-9]+/);
        if (!n) {
          setAnswer("원하는 음량을 0~200%로 알려 주세요.");
          return;
        }
        const volume = Math.min(200, Number(n[0]));
        setMix(id, { volume });
        setAnswer(people[id][0] + "님의 음량을 " + volume + "%로 바꿨어요.");
      } else {
        setMix(
          id,
          text.includes("뮤트")
            ? { muted: !text.includes("해제") }
            : { translated: !/원음|끄기/.test(text) },
        );
        setAnswer(people[id][0] + "님의 듣기 설정을 변경했어요.");
      }
      return;
    }
    if (text.includes("질문") && read().record !== "live") {
      setAnswer("전원 동의 후 기록한 대화가 있어야 질문할 수 있어요.");
      return;
    }
    if (text === "/코드") {
      const { inviteActive, inviteCode, inviteUntil } = read();
      setAnswer(
        inviteActive && (!inviteUntil || inviteUntil > Date.now())
          ? "서버 초대 코드 · " + inviteCode
          : "활성화된 초대 코드가 없어요.",
      );
      return;
    }
    const destination = text.includes("용어")
      ? "term-add"
      : text.includes("초대")
        ? "party-invite"
        : text.includes("방 만들기")
          ? "party-confirm"
          : text.includes("전적")
            ? "plugin"
            : text.includes("기록 시작")
              ? "rec-start"
              : text.includes("기록 중지")
                ? "rec-end"
                : text.includes("기록 삭제")
                  ? "rec-delete"
                  : text.includes("질문")
                    ? "rec-query"
                    : text.includes("게임 변경")
                      ? "game-edit"
                      : /내보내기|타임아웃/.test(text)
                        ? "shared"
                        : null;
    if (!destination) {
      setAnswer("어떤 작업을 할까요? 명령어 보기에서 선택해 주세요.");
      return;
    }
    if (destination === "term-add") update({ editing: "" });
    update({ agent: false, commandQuery: null });
    go(destination, true, text);
  }
  return (
    <div className="pp-floater t-r">
      {agent && (
        <section
          className="assistant-panel"
          role="dialog"
          aria-label="PingPong AI"
        >
          <header>
            <img width="25" alt="" src="/robot.svg" />
            <b>PingPong AI</b>
            <button data-go="set-agent" aria-label="AI 설정">
              <Settings size={18} />
            </button>
            <button
              aria-label="AI 채팅 닫기"
              onClick={() => {
                setListening(false);
                update({ agent: false, commandQuery: null });
              }}
            >
              <X size={19} />
            </button>
          </header>
          {query !== null ? (
            <CommandList
              inline
              query={query}
              select={select}
              close={() => {
                setQuery(null);
                input.current?.focus();
              }}
            />
          ) : (
            <div className="assistant-chat">
              {last && <p>{last}</p>}
              <div role="status">
                {listening ? "듣는 중 · 팀원 송출 차단 (시연)" : answer}
              </div>
              <button
                type="button"
                onClick={() => {
                  setListening(false);
                  setQuery("");
                }}
              >
                명령어 보기
              </button>
              <button onClick={() => select("/음량 Alex 70")}>
                Alex 음량 70%
              </button>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.stopPropagation();
              e.preventDefault();
              execute();
            }}
          >
            <button
              type="button"
              aria-label="음성 호출 예시"
              aria-pressed={listening}
              onClick={() => {
                setQuery(null);
                setListening(!listening);
              }}
            >
              <Mic size={18} />
            </button>
            <input
              ref={input}
              placeholder="AI에게 메시지 보내기"
              aria-label="AI 명령"
              value={command}
              onChange={(e) => {
                const text = e.target.value;
                update({ command: text });
                setQuery(text.startsWith("/") ? text : null);
              }}
            />
            <button aria-label="AI에게 보내기" disabled={!command.trim()}>
              <Send size={18} />
            </button>
          </form>
        </section>
      )}
      <button
        className="pp-launch"
        title="PingPong AI · F7"
        aria-label="PingPong AI 열기"
        aria-expanded={agent}
        aria-keyshortcuts="F7"
        onClick={() => {
          setListening(false);
          setQuery(null);
          update({ agent: !agent });
        }}
      >
        <img
          className="pp-robot"
          width="28"
          height="28"
          src="/robot.svg"
          alt=""
        />
      </button>
    </div>
  );
}
