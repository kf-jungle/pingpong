import { DisplaySelect } from "../../shared/display/DisplayProvider";
import { useDisplay } from "../../shared/display/language";
import { NotificationSettings } from "./NotificationCenter";
import { Link } from "react-router";
import type { settings } from "../workspace/pages";
import { useMember } from "../account/account";
import { AccountSettings } from "../account/AccountSettings";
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
  "set-notify": {},
  "set-display": {
    밝기: ["시스템 설정", "라이트", "다크"],

    "글자 크기": ["기본", "크게"],
  },
  "set-keys": {
    "마이크 켜기 / 끄기": [],
    "통역 켜기 / 끄기": [],
    "눌러서 말하기": [],
    "화면 공유": [],
  },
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
  const { t } = useDisplay();
  const member = useMember();
  if (id === "set-notify") return <NotificationSettings />;
  if (id === "set-voice")
    return (
      <div className="pg-s web-content">
        <div className="web-settings">
          <AudioControls>
            <label className="fld">
              {t("마이크 전송 방식")}
              <select className="rev-input" disabled>
                <option>{t("음성 감지")}</option>
                <option>{t("눌러서 말하기")}</option>
              </select>
            </label>
          </AudioControls>
          <Link to="/screens/set-myvoice">{t("내 목소리 관리")}</Link>
        </div>
      </div>
    );
  const locked = Object.entries(options[id]).filter(
    ([label]) => !member || !accountFields.includes(label),
  );
  return (
    <div className="pg-s web-content">
      {id === "set-display" && <DisplaySelect />}
      <AccountSettings id={id} />
      {id === "set-privacy" && <RoomConsentSettings target="room" />}
      {id === "set-camera" && (
        <div className="web-empty">{t("카메라 미리보기")}</div>
      )}
      {locked.length > 0 && (
        <div className="web-settings">
          <p className="mut">
            {t("아래 설정은 준비 중이에요.")}{" "}
            {id === "set-translate" &&
              !member &&
              t("실제 통역 언어는 방 입장 전에 선택할 수 있어요.")}
          </p>
          <fieldset className="pp-stack" disabled>
            {locked.map(([label, items]) => (
              <label className="fld" key={label}>
                {t(label)}
                {items.length ? (
                  <select className="rev-input">
                    {items.map((item) => (
                      <option key={item}>{t(item)}</option>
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
              {t("변경사항 저장")}
            </button>
          </fieldset>
          {id === "set-privacy" && (
            <Link to="/screens/blocked">{t("차단 목록")}</Link>
          )}
        </div>
      )}
    </div>
  );
}
