import { useAgentKey } from "./device";
import { DisplayPanel, KeyPanel } from "./DevicePanels";
import { NotificationSettings } from "./NotificationCenter";
import { Link } from "react-router";
import type { settings } from "../workspace/pages";
import { useMember } from "../account/account";
import { AccountSettings } from "../account/AccountSettings";
import { AudioControls } from "./AudioControls";
import { TransmitMode } from "./TransmitMode";
import { RoomConsentSettings } from "./RoomConsentSettings";
import { languages } from "../room/roomApi";

type Setting = keyof typeof settings;
const options: Record<Setting, Record<string, string[]>> = {
  "set-profile": { 닉네임: [], "사용자 이름": [], 자기소개: [] },
  "set-server-profile": {
    서버: ["서버 선택"],
    "서버 닉네임": [],
    "서버 소개": [],
  },
  "set-account": { 이메일: [], 비밀번호: [] },
  "set-privacy": {
    "친구 요청": ["모두", "친구의 친구", "받지 않기"],
    "개인 메시지": ["친구만", "받지 않기"],
  },
  "set-voice": {},
  "set-translate": {
    "내가 말할 언어": Object.values(languages),
    "통역을 들을 언어": Object.values(languages),
    자막: ["원문과 번역", "번역만", "끄기"],
  },
  "set-filter": {
    "번역 표현": ["원문 유지", "부드럽게"],
    "민감한 표현": ["표시", "가리기"],
  },
  "set-agent": {
    "답변 언어": Object.values(languages),
  },
  "set-camera": { 카메라: ["시스템 기본값"], "영상 배경": ["없음", "흐리게"] },
  "set-notify": {},
  "set-display": {},
  "set-keys": {},
};

// 회원이면 계정 설정에서 실제로 바꾸는 항목이라 잠긴 칸으로 다시 보여 주지 않는다.
const accountFields = [
  "닉네임",
  "이메일",
  "비밀번호",
  "내가 말할 언어",
  "통역을 들을 언어",
];

export function SettingsPanel({ id }: { id: Setting }) {
  const member = useMember();
  const agentKey = useAgentKey();
  if (id === "set-display" || id === "set-keys")
    return (
      <div className="pg-s web-content">
        {id === "set-display" ? <DisplayPanel /> : <KeyPanel />}
      </div>
    );
  if (id === "set-notify") return <NotificationSettings />;
  if (id === "set-voice")
    return (
      <div className="pg-s web-content">
        <div className="web-settings">
          <AudioControls>
            <TransmitMode />
          </AudioControls>
          <Link to="/screens/set-myvoice">내 목소리 관리</Link>
        </div>
      </div>
    );
  const locked = Object.entries(options[id]).filter(
    ([label]) => !member || !accountFields.includes(label),
  );
  return (
    <div className="pg-s web-content">
      <AccountSettings id={id} />
      {id === "set-agent" && (
        <div className="web-settings">
          <b>에이전트 호출 · {agentKey || "키 미지정"}</b>
          <Link to="/screens/set-keys">호출 키 설정</Link>
        </div>
      )}
      {id === "set-privacy" && <RoomConsentSettings target="room" />}
      {id === "set-camera" && <div className="web-empty">카메라 미리보기</div>}
      {locked.length > 0 && (
        <div className="web-settings">
          <p className="mut">
            {member ? "아래 설정은" : "설정 저장은"} 준비 중이에요.{" "}
            {id === "set-translate" &&
              !member &&
              "실제 통역 언어는 방 입장 전에 선택할 수 있어요."}
          </p>
          <fieldset className="pp-stack" disabled>
            {locked.map(([label, items]) => (
              <label className="fld" key={label}>
                {label}
                {items.length ? (
                  <select className="rev-input">
                    {items.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="rev-input"
                    type={label === "비밀번호" ? "password" : "text"}
                  />
                )}
              </label>
            ))}
            <button type="button" className="btn pri">
              변경사항 저장
            </button>
          </fieldset>
          {id === "set-privacy" && <Link to="/screens/blocked">차단 목록</Link>}
        </div>
      )}
    </div>
  );
}
