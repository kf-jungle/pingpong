import { X } from "lucide-react";
import { useEffect, useRef } from "react";

const commands = [
  ["/음량 Alex 70", "팀원 소리 조절"],
  ["/뮤트 Alex", "내게만 음소거"],
  ["/통역 Alex 끄기", "원음으로 듣기"],
  ["/번역음 Alex", "통역 켜기"],
  ["/코드", "초대 코드 확인"],
  ["/방 만들기 듀오 연습", "음성방 만들기"],
  ["/초대 Alex", "초대 보내기"],
  ["/용어 개피 = 체력이 거의 없다", "이 방에 등록"],
  ["/기록 시작", "전원 동의 요청"],
  ["/질문 어디", "기록에서 답 찾기"],
  ["/기록 중지", "기록 관리"],
  ["/기록 삭제", "저장한 텍스트 삭제"],
  ["/게임 변경 발로란트", "서버 대표 게임"],
  ["/타임아웃 Alex", "관리자만 · 10분"],
  ["/내보내기 Alex", "관리자만 · 통화에서 제외"],
  ["/전적", "외부 플러그인"],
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
