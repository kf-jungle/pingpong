import { AgentHeader, VoiceRoomLayout } from "../../shared/layouts";
export function ClarifyScreen() {
  return (
    <>
      <VoiceRoomLayout />
      <div className="pp-floater t-r">
        <section
          className="pp-agent-wrap pp-agent"
          id="pp-agent-chat"
          role="dialog"
          aria-label="PingPong AI"
        >
          <AgentHeader />
          <div
            className="pp-ai-chat"
            role="log"
            aria-live="polite"
            aria-label="나와 AI의 대화"
          >
            <div className="pp-ai-private">
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g14e2f7fa17" />
              </svg>
              나에게만 보이는 대화
            </div>
            <div className="pp-ai-msg">무엇을 도와드릴까요?</div>
            <div className="pp-ai-msg mine">팀원 음량 낮춰줘</div>
            <div className="pp-ai-msg pp-answer">어느 팀원을 말하나요?</div>
          </div>
          <div className="pp-phase pp-announcement" role="status">
            <b>확인이 필요해요</b>
          </div>
          <div className="pp-choices">
            <button type="button" data-cmd="/팀원 음량 낮춰줘 Alex">
              <b>/팀원 음량 낮춰줘 Alex</b>
              <span>EN</span>
            </button>
          </div>
          <form className="pp-entry">
            <button
              type="button"
              data-pp="listen"
              aria-label="음성 호출 예시"
              title="음성 호출 예시 · F7"
              aria-pressed="false"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#g6a881dcd08" />
              </svg>
            </button>
            <input
              aria-label="AI에게 메시지 보내기"
              placeholder="AI에게 메시지 보내기"
              title="/ 를 입력해 명령어 보기"
              maxLength={160.0}
              autoComplete="off"
              defaultValue=""
            />
            <button type="submit" aria-label="AI에게 보내기" disabled>
              <svg className="ic" viewBox="0 0 24 24">
                <use href="/artwork.svg#gc26d55ba54" />
              </svg>
            </button>
          </form>
        </section>
        <button
          type="button"
          className="pp-launch"
          data-pp="agent"
          aria-label="PingPong AI 접기"
          title="채팅창 접기"
          aria-haspopup="dialog"
          aria-expanded="true"
          aria-keyshortcuts="F7"
          aria-controls="pp-agent-chat"
        >
          <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
            <use href="/artwork.svg#ge28539fde2" />
          </svg>
        </button>
      </div>
    </>
  );
}
