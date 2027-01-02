import { actions, conflict, useDevice } from "./device";
import { useEffect, useState } from "react";
import { setTransmit, talkKeyAllowed, useAudio } from "../call/audioSettings";
import { talkKeyLabel, talkKeyScope, useTalkKey } from "../call/pushToTalk";

const scopeNotes = {
  browser:
    "브라우저에서는 PingPong 탭이 앞에 있을 때만 키가 동작해요. 게임 중에 쓰려면 데스크톱 앱을 사용해 주세요.",
  oldApp:
    "지금은 PingPong 창이 앞에 있을 때만 키가 동작해요. 앱을 업데이트하면 게임 중에도 쓸 수 있어요.",
  window: "이 기기에서는 PingPong 창이 앞에 있을 때만 키가 동작해요.",
  anywhere:
    "게임 중에도 키가 동작해요. Windows에서 게임을 관리자 권한으로 실행했다면 PingPong도 관리자 권한으로 실행해 주세요.",
};

/** 마이크 전송 방식과 말하기 키. 키를 고르기 전에는 음성 감지를 유지한다. */
export function TransmitMode() {
  const { transmit, talkKey } = useAudio();
  const unsupported = useTalkKey((s) => s.unsupported);
  const editing = useDevice((s) => s.editing);
  const picking = editing === "ptt";
  const setPicking = (on: boolean) =>
    useDevice.setState({ editing: on ? "ptt" : null });
  const [rejected, setRejected] = useState("");
  useEffect(() => {
    if (!picking) return;
    const cancel = () => setPicking(false);
    function pick(event: KeyboardEvent) {
      // Tab과 Enter는 키보드로 화면을 쓰는 사람이 계속 쓸 수 있게 둔다.
      if (event.key === "Tab" || event.key === "Enter") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (event.key === "Escape") return cancel();
      if (
        !talkKeyAllowed(event.code) ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey
      )
        return setRejected("글자, 숫자, F8 같은 키 하나만 눌러 주세요.");
      const used = conflict(useDevice.getState().prefs.keys, event.code);
      if (used) return setRejected(actions[used] + "에 지정된 키예요.");
      setTransmit("press", event.code);
      cancel();
    }
    window.addEventListener("keydown", pick, true);
    window.addEventListener("blur", cancel);
    const stop = window.pingpongDesktop?.onShortcut?.((id) =>
      setRejected(actions[id] + "에 지정된 키예요."),
    );
    return () => {
      stop?.();
      if (useDevice.getState().editing === "ptt") cancel();
      window.removeEventListener("keydown", pick, true);
      window.removeEventListener("blur", cancel);
    };
  }, [picking]);
  function startPicking() {
    setRejected("");
    setPicking(true);
  }
  const press = transmit === "press" || picking;
  return (
    <>
      <div className="pp-row">
        <div>
          <b>마이크 전송 방식</b>
          <p className="pp-note">
            {press
              ? "키를 누르는 동안만 내 목소리를 보내요. 말끝이 잘리지 않게 키를 뗀 뒤 0.2초 더 보내요."
              : "말소리가 나면 자동으로 보내요."}
          </p>
        </div>
        <select
          className="rev-input"
          disabled={!!editing && !picking}
          aria-label="마이크 전송 방식"
          value={press ? "press" : "auto"}
          onChange={(event) => {
            const next = event.target.value === "press" ? "press" : "auto";
            setTransmit(next);
            if (next === "press" && !talkKey) startPicking();
            else setPicking(false);
          }}
        >
          <option value="auto">음성 감지</option>
          <option value="press">눌러서 말하기</option>
        </select>
      </div>
      {!press && talkKey && (
        <div className="pp-row">
          <span>저장된 말하기 키 · {talkKeyLabel(talkKey)}</span>
          <button
            type="button"
            disabled={!!editing}
            className="btn"
            onClick={() => setTransmit("auto", "")}
          >
            키 해제
          </button>
        </div>
      )}
      {press && (
        <div className="pp-row">
          <div>
            <b id="talk-key">말하기 키</b>
            <p className="pp-note" role="status">
              {!picking
                ? scopeNotes[talkKeyScope(unsupported)]
                : rejected
                  ? rejected
                  : talkKey
                    ? "게임에서 쓰지 않는 키를 골라 주세요."
                    : "키를 고르기 전에는 음성 감지로 전송해요. 게임에서 쓰지 않는 키를 골라 주세요."}
            </p>
          </div>
          <button
            type="button"
            className="btn"
            disabled={!!editing && !picking}
            aria-describedby="talk-key"
            aria-pressed={picking}
            onClick={() => (picking ? setPicking(false) : startPicking())}
          >
            {picking
              ? "키를 누르세요 · 취소 Esc"
              : `${talkKeyLabel(talkKey)} · 바꾸기`}
          </button>
        </div>
      )}
    </>
  );
}
