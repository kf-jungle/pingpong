import { useEffect, useState, useCallback } from "react";
import { Check, Monitor, Moon, Sun, RotateCcw, X } from "lucide-react";
import { useAudio } from "../call/audioSettings";
import { TransmitMode } from "./TransmitMode";
import {
  actions,
  accelerator,
  changeKeys,
  defaults,
  effective,
  ids,
  label,
  saveDevice,
  useDevice,
  type Action,
} from "./device";

const themes = [
  ["system", "시스템 설정", Monitor],
  ["light", "라이트", Sun],
  ["dark", "다크", Moon],
] as const;
const sizes = [
  ["small", "작게"],
  ["normal", "기본"],
  ["large", "크게"],
] as const;
export function DisplayPanel() {
  const { theme, size } = useDevice((s) => s.prefs);
  const warning = useDevice((s) => s.warning);
  return (
    <div className="device-panel">
      <section>
        <h2>화면 테마</h2>
        <div className="theme-options" role="group" aria-label="화면 테마">
          {themes.map(([value, name, Icon]) => (
            <button
              type="button"
              key={value}
              aria-pressed={theme === value}
              onClick={() => saveDevice({ theme: value })}
            >
              <span aria-hidden="true" className={"sample sample-" + value}>
                <i />
                <i />
                <i />
              </span>
              <span>
                <Icon size={17} />
                {name}
                {theme === value && <Check size={17} />}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h2>글자 크기</h2>
        <div className="type-options" role="group" aria-label="글자 크기">
          {sizes.map(([value, name]) => (
            <button
              type="button"
              key={value}
              aria-pressed={size === value}
              onClick={() => saveDevice({ size: value })}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="display-preview">
          <img src="/pingpong.svg" alt="" width="32" height="32" />
          <div>
            <b>PingPong</b>
            <small>미리보기</small>
            <p>다 같이 준비되면 시작할게요.</p>
          </div>
        </div>
      </section>
      <footer>
        <span>{warning || "이 기기에 자동으로 저장돼요."}</span>
        <button
          type="button"
          className="reset-keys"
          onClick={() => saveDevice({ theme: "system", size: "normal" })}
        >
          <RotateCcw size={15} />
          기본값으로
        </button>
      </footer>
    </div>
  );
}

export function KeyPanel() {
  const {
    prefs: { keys },
    unavailable,
    editing,
    busy,
    warning,
  } = useDevice();
  const [error, setError] = useState("");
  const talkKey = useAudio((s) => s.talkKey);
  const audioNotice = useAudio((s) => s.notice);
  const desktop = window.pingpongDesktop;
  const selected = effective(keys, talkKey);
  function pick(id: Action | null) {
    setError("");
    useDevice.setState({ editing: id });
  }
  const save = useCallback(
    async (id: Action, k: string) => {
      const message = await changeKeys({ ...keys, [id]: k }, id);
      if (!message) pick(null);
      else setError(message);
    },
    [keys],
  );
  useEffect(() => {
    if (!editing || editing === "ptt") return;
    const id = editing;
    const cancel = () => pick(null);
    function capture(e: KeyboardEvent) {
      if (e.key === "Tab") return cancel();
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") return cancel();
      if (e.repeat || ["Control", "Meta", "Shift", "Alt"].includes(e.key))
        return;
      const k = accelerator(e);
      if (!k)
        return setError(
          "기능 키(F7 등) 또는 Ctrl·⌘·Alt와 문자나 숫자의 조합을 사용해 주세요. 일부 시스템 키는 제외돼요.",
        );
      void save(id, k);
    }
    window.addEventListener("keydown", capture, true);
    window.addEventListener("blur", cancel);
    // 이미 등록한 전역 키는 브라우저의 keydown 대신 앱으로 들어온다.
    const stop = desktop?.onShortcut?.((_, key) => void save(id, key));
    return () => {
      window.removeEventListener("keydown", capture, true);
      window.removeEventListener("blur", cancel);
      stop?.();
      if (useDevice.getState().editing === id) cancel();
    };
  }, [editing, desktop, save]);
  return (
    <div className="device-panel">
      <section>
        <h2>통화 단축키</h2>
        <p className="device-note">
          {desktop?.shortcuts
            ? "통화 중에는 게임 화면에서도 사용할 수 있어요."
            : "이 창에서 통화할 때만 작동해요. 게임 중에는 최신 데스크톱 앱을 사용해 주세요."}
        </p>
        {ids.map((id) => (
          <div className="shortcut-row" key={id}>
            <div>
              <b>{actions[id]}</b>
              {id === "agent" && (
                <p className="device-note">
                  한 번 누르면 5초 동안 명령을 기다려요. 원음을 듣는 팀원에게는
                  말이 들릴 수 있어요.
                </p>
              )}
              {id === "overlay" && !desktop?.toggleOverlay && (
                <p className="device-note">
                  데스크톱 앱에서만 사용할 수 있어요.
                </p>
              )}
              {keys[id] && !selected[id] && (
                <p className="device-error">
                  눌러서 말하기에 사용 중이에요. 다른 키를 지정해 주세요.
                </p>
              )}
              {unavailable.includes(id) && (
                <p className="device-error">이 기기에서 등록하지 못했어요.</p>
              )}
              {editing === id && error && (
                <p role="alert" className="device-error">
                  {error}
                </p>
              )}
            </div>
            <div className="shortcut-buttons">
              <button
                className="shortcut-key"
                type="button"
                disabled={
                  busy ||
                  editing === "ptt" ||
                  (id === "overlay" && !desktop?.toggleOverlay)
                }
                aria-pressed={editing === id}
                aria-label={
                  actions[id] +
                  " 단축키 " +
                  (editing === id ? "입력 취소" : label(keys[id]) || "지정")
                }
                onClick={() => pick(editing === id ? null : id)}
              >
                {editing === id
                  ? "키 입력 · Esc 취소"
                  : label(keys[id]) || "키 지정"}
              </button>
              {keys[id] && (
                <button
                  type="button"
                  disabled={busy || !!editing}
                  className="clear-key"
                  aria-label={actions[id] + " 단축키 해제"}
                  onClick={() => void save(id, "")}
                >
                  <X size={16} />
                </button>
              )}
            </div>
          </div>
        ))}
        <p className="device-note">
          호출 후 5초 안에 시작한 말의 첫 문장은 일반 대화여도 글로 변환되어
          OpenAI로 전송될 수 있어요. 음소거 중에는 호출할 수 없어요.
        </p>
      </section>
      <section>
        <h2>눌러서 말하기</h2>
        <TransmitMode />
        {audioNotice && (
          <p className="device-error" role="alert">
            {audioNotice}
          </p>
        )}
      </section>
      <section className="shortcut-search">
        <b>메시지 검색</b>
        <kbd>{label("CommandOrControl+F")}</kbd>
      </section>
      {!editing && error && (
        <p className="device-error" role="alert">
          {error}
        </p>
      )}
      <footer>
        <span>{warning || "이 기기에 자동으로 저장돼요."}</span>
        <button
          type="button"
          className="reset-keys"
          disabled={busy || !!editing}
          onClick={async () =>
            setError(await changeKeys(effective(defaults, talkKey)))
          }
        >
          <RotateCcw size={15} />
          통화 단축키 초기화
        </button>
      </footer>
    </div>
  );
}
