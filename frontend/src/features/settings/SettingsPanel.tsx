import { Link } from "react-router";
import type { settings } from "../workspace/pages";
import { AudioControls } from "./AudioControls";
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
    "에이전트 호출": ["단축키", "버튼"],
    "답변 언어": Object.values(languages),
  },
  "set-camera": { 카메라: ["시스템 기본값"], "영상 배경": ["없음", "흐리게"] },
  "set-notify": {
    알림: ["모든 메시지", "멘션만", "끄기"],
    "알림 소리": ["켜기", "끄기"],
  },
  "set-display": {
    밝기: ["시스템 설정", "라이트", "다크"],
    "화면 언어": Object.values(languages),
    "글자 크기": ["기본", "크게"],
  },
  "set-keys": {
    "마이크 켜기 / 끄기": [],
    "통역 켜기 / 끄기": [],
    "눌러서 말하기": [],
    "화면 공유": [],
  },
};

export function SettingsPanel({ id }: { id: Setting }) {
  if (id === "set-voice")
    return (
      <div className="pg-s web-content">
        <div className="web-settings">
          <AudioControls>
            <label className="fld">
              마이크 전송 방식
              <select className="rev-input" disabled>
                <option>음성 감지</option>
                <option>눌러서 말하기</option>
              </select>
            </label>
          </AudioControls>
          <Link to="/screens/set-myvoice">내 목소리 관리</Link>
        </div>
      </div>
    );
  return (
    <div className="pg-s web-content">
      {id === "set-privacy" && <RoomConsentSettings target="room" />}

      {id === "set-camera" && <div className="web-empty">카메라 미리보기</div>}
      <div className="web-settings">
        <p className="mut">
          설정 저장은 준비 중이에요.{" "}
          {id === "set-translate" &&
            "실제 통역 언어는 방 입장 전에 선택할 수 있어요."}
        </p>
        <fieldset className="pp-stack" disabled>
          {Object.entries(options[id]).map(([label, items]) => (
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
        {id === "set-account" && <Link to="/screens/login">로그인</Link>}
        {id === "set-privacy" && <Link to="/screens/blocked">차단 목록</Link>}
      </div>
    </div>
  );
}
