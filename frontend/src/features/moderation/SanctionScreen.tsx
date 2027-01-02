import { useState } from "react";
import { BanConfirmation } from "./BanConfirmation";
import { ChannelLayout } from "../../shared/layouts";
const choices = [
  {
    key: "timeout",
    title: "타임아웃",
    text: "정한 시간 동안 글쓰기와 발언을 막고, 끝나면 되돌립니다.",
    icon: "g0577bdb8af",
  },
  {
    key: "kick",
    title: "내보내기",
    text: "지금 서버에서 나갑니다. 초대를 받으면 다시 올 수 있습니다.",
    icon: "g30153f3e80",
  },
  {
    key: "ban",
    title: "차단",
    text: "풀어 줄 때까지 다시 들어올 수 없습니다.",
    icon: "g609e4ba82b",
  },
] as const;

export function SanctionScreen() {
  const [action, setAction] = useState<"timeout" | "kick">("timeout");
  const [reasons, setReasons] = useState({ timeout: "", kick: "" });
  const [duration, setDuration] = useState("1시간");
  const [confirmingBan, setConfirmingBan] = useState(false);
  const selected = confirmingBan ? "ban" : action;
  return (
    <>
      <ChannelLayout />
      <div className="scrim dv-mid">
        <section
          className="dlg t-r w6"
          role="dialog"
          aria-label="Zoe를 어떻게 제한할까요?"
        >
          <header className="dlg-h">
            <div className="grow">
              <h2>Zoe를 어떻게 제한할까요?</h2>
            </div>
            <button
              className="ib"
              type="button"
              aria-label="닫기"
              data-return=""
              data-go="channel-text"
            >
              <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                <use href="/artwork.svg#ga233ce88ca" />
              </svg>
            </button>
          </header>
          <div className="dlg-b">
            <div
              role="radiogroup"
              className="col"
              style={{ rowGap: "8px", columnGap: "8px" }}
            >
              {choices.map(({ key, title, text, icon }) => (
                <button
                  key={key}
                  className="opt"
                  type="button"
                  role="radio"
                  aria-checked={selected === key}
                  onClick={() =>
                    key === "ban" ? setConfirmingBan(true) : setAction(key)
                  }
                >
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <use href={`/artwork.svg#${icon}`} />
                  </svg>
                  <span className="grow">
                    <span className="str">{title}</span>
                    <br />
                    <span className="sm mut">{text}</span>
                  </span>
                  <span className={selected === key ? "ck rd on" : "ck rd"}>
                    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                      <use href="/artwork.svg#g614b95e7d4" />
                    </svg>
                  </span>
                </button>
              ))}
            </div>
            {selected === "timeout" && (
              <div className="fld">
                <span className="lb">시간</span>
                <div className="seg">
                  {["10분", "1시간", "하루", "일주일"].map((period) => (
                    <button
                      key={period}
                      type="button"
                      className={period === duration ? "on" : ""}
                      aria-pressed={period === duration}
                      onClick={() => setDuration(period)}
                    >
                      {period}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {selected !== "ban" && (
              <label className="fld">
                <span className="lb">
                  {selected === "timeout" ? "타임아웃" : "내보내기"} 사유
                </span>
                <input
                  className="inp"
                  type="text"
                  autoComplete="off"
                  value={reasons[selected]}
                  onChange={(event) =>
                    setReasons({ ...reasons, [selected]: event.target.value })
                  }
                />
              </label>
            )}
            <p className="hint">
              화면 미리보기입니다. 실제 조치는 적용되지 않습니다.
            </p>
          </div>
          <footer className="dlg-f">
            <button
              className="btn qui"
              type="button"
              data-return=""
              data-go="members"
            >
              취소
            </button>
            <button className="btn dan" type="button" disabled>
              {selected === "timeout"
                ? `${duration} 타임아웃`
                : selected === "kick"
                  ? "내보내기"
                  : "차단"}
            </button>
          </footer>
        </section>
      </div>
      {confirmingBan && (
        <BanConfirmation
          action="ban"
          target="Zoe"
          onCancel={() => setConfirmingBan(false)}
        />
      )}
    </>
  );
}
