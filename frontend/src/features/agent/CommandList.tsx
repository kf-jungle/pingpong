import { X } from "lucide-react";
import { useEffect, useRef } from "react";

// 실제로 쓸 수 있는 명령만 시연한다. 실제 화면은 서버의 목록을 받아 SlashList로 보여 준다.
const commands = [
  ["/음량 Alex 70", "팀원 소리 조절"],
  ["/음소거 Alex", "내게만 음소거"],
  ["/음소거해제 Alex", "다시 듣기"],
  ["/원음 Alex", "원음 함께 듣기"],
  ["/원음끄기 Alex", "통역만 듣기"],
  ["/언어 영어", "듣는 언어 바꾸기"],
  ["/코드", "초대 코드 확인"],
  ["/용어 개피 = 체력이 거의 없다", "이 방에 등록"],
  ["/방 배그 듀오", "방 만들기"],
  ["/내보내기 Alex", "팀원 내보내기 (방장)"],
  ["/게임 발로란트", "게임 바꾸기 (방장)"],
] as const;

export function CommandList({
  query,
  select,
  close,
  inline = false,
}: {
  query: string;
  select: (value: string) => void;
  close: () => void;
  inline?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const filtered = commands.filter(([text]) =>
    text.toLowerCase().startsWith(query.toLowerCase()),
  );
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    function outside(e: PointerEvent) {
      const container = root.current?.closest(".assistant-panel,.wr");
      if (e.target instanceof Node && !container?.contains(e.target)) close();
    }
    window.addEventListener("keydown", escape, true);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("pointerdown", outside);
    };
  }, [close]);
  return (
    <div
      ref={root}
      role="group"
      aria-label="슬래시 명령어"
      className={"command-list" + (inline ? "" : " composer-popup")}
    >
      <div className="command-title">
        PingPong AI · 나에게만 표시
        <button type="button" aria-label="명령어 목록 닫기" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <div className="command-items" key={query}>
        {filtered.map(([text, description]) => (
          <button type="button" key={text} onClick={() => select(text)}>
            <b>{text}</b>
            <span>{description}</span>
          </button>
        ))}
        {!filtered.length && <p>일치하는 명령어가 없어요.</p>}
      </div>
    </div>
  );
}
