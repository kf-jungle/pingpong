import { useDisplay } from "../../shared/display/language";
import { useEffect, useRef, useState } from "react";
import { MonitorUp } from "lucide-react";
import {
  fullscreenSupported,
  readShareSettings,
  saveShareSettings,
  shareAudioSupported,
  type ShareSettings,
} from "../call/screenShare";
import { VolumeSlider } from "./CallDock";
import { RoomDialog } from "./RoomDialog";
import {
  setRoomScreen,
  setRoomShareVolume,
  startRoomShare,
  stopRoomShare,
  useRoomCall,
  watchRoomShare,
} from "./roomCall";
import type { Room } from "./useRoom";

function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="cr-share-choice">
      <b>{label}</b>
      <div className="cr-switch" role="group" aria-label={label}>
        {options.map(([option, text]) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            onClick={() => onChange(option)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ShareDialog({ close }: { close: () => void }) {
  const { t } = useDisplay();
  const [settings, setSettings] = useState(readShareSettings);
  const [remember, setRemember] = useState(false);
  const { sharePending, shareNotice } = useRoomCall();
  const audioSupported = shareAudioSupported();
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    // 지난 공유의 안내를 새 공유의 결과로 오해하지 않게 한다.
    useRoomCall.setState({ shareNotice: "" });
    return () => {
      open.current = false;
    };
  }, []);
  const change = (update: Partial<ShareSettings>) =>
    setSettings({ ...settings, ...update });
  async function start() {
    if (remember) saveShareSettings(settings);
    const started = await startRoomShare({
      ...settings,
      audio: settings.audio && audioSupported,
    });
    // 고르는 사이에 이 창을 닫고 다른 창을 열었으면 그 창을 닫지 않는다.
    if (started && open.current) close();
  }
  function cancel() {
    stopRoomShare();
    close();
  }
  return (
    <RoomDialog title={t("화면 공유")} close={cancel}>
      <p>{t("다음 창에서 보여 줄 화면이나 앱 창을 골라 주세요.")}</p>
      <Choice
        label={t("화질")}
        options={[
          ["720p", "720p"],
          ["1080p", "1080p"],
        ]}
        value={settings.resolution}
        onChange={(resolution) => change({ resolution })}
      />
      <Choice
        label={t("초당 화면 수")}
        options={[
          [30, "30"],
          [60, "60"],
        ]}
        value={settings.frameRate}
        onChange={(frameRate) => change({ frameRate })}
      />
      <small>{t("화질을 올리면 인터넷과 컴퓨터를 더 많이 써요.")}</small>
      <label>
        <input
          type="checkbox"
          checked={settings.audio && audioSupported}
          disabled={!audioSupported}
          onChange={(event) => change({ audio: event.target.checked })}
        />{" "}
        {t("컴퓨터 소리 함께 보내기")}
      </label>
      <small>
        {t(
          audioSupported
            ? "음악이나 알림처럼 다른 앱에서 나는 소리도 함께 들려요."
            : "이 브라우저에서는 소리를 함께 보낼 수 없어요. 최신 Chrome이나 Edge를 사용해 주세요.",
        )}
      </small>
      <label>
        <input
          type="checkbox"
          checked={remember}
          onChange={(event) => setRemember(event.target.checked)}
        />{" "}
        {t("다음에도 이 설정 쓰기")}
      </label>
      {shareNotice && <p role="status">{t(shareNotice)}</p>}
      <footer className="cr-actions">
        <button type="button" onClick={cancel}>
          {t("취소")}
        </button>
        <button
          type="button"
          className="cr-primary"
          disabled={sharePending}
          onClick={() => void start()}
        >
          {t(sharePending ? "화면 고르는 중…" : "화면 고르기")}
        </button>
      </footer>
    </RoomDialog>
  );
}

/** 영상 칸이 커지면 LiveKit이 그 크기에 맞는 화질을 보내므로 전체 화면에서 더 선명해진다. */
function SharedScreen({ label, audio }: { label: string; audio: boolean }) {
  const { t } = useDisplay();
  const volume = useRoomCall((s) => s.shareVolume);
  const box = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  // Esc나 브라우저 버튼으로 끝내도 버튼 문구를 맞춘다.
  useEffect(() => {
    const update = () =>
      setFull(!!box.current && document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  async function toggle() {
    try {
      if (full) await document.exitFullscreen();
      else await box.current?.requestFullscreen();
    } catch {
      useRoomCall.setState({
        shareNotice: "전체 화면을 바꾸지 못했어요. 다시 시도해 주세요.",
      });
    }
  }
  const canFill = fullscreenSupported();
  return (
    <div ref={box} className="cr-screen">
      <video
        ref={setRoomScreen}
        aria-label={label}
        autoPlay
        muted
        playsInline
      />
      {(audio || canFill) && (
        <div className="cr-screen-tools">
          {audio && (
            <VolumeSlider
              label={t("공유 소리 음량")}
              volume={volume}
              max={200}
              onChange={setRoomShareVolume}
            />
          )}
          {canFill && (
            <button type="button" onClick={() => void toggle()}>
              {t(full ? "전체 화면 끝내기" : "전체 화면")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** 공유 중인 사람을 보여 주고, 고른 한 사람의 화면만 받는다. */
export function RoomShares({ room }: { room: Room }) {
  const { t } = useDisplay();
  const call = useRoomCall((s) => s.call);
  // 방 화면을 떠나면 영상 없이 공유 소리만 남지 않게 그만 본다.
  useEffect(() => () => watchRoomShare(), []);
  const { sharing, shares = [], watching } = call ?? {};
  if (!sharing && !shares.length && !watching) return null;
  const nickname = (id: string) =>
    room.participants.find((p) => p.id === id)?.nickname ?? t("참여자");
  return (
    <section className="cr-shares" aria-label={t("화면 공유")}>
      <ul>
        {sharing && (
          <li>
            <MonitorUp size={18} aria-hidden="true" />
            <span>
              {t("내 화면을 공유하고 있어요")}
              {!sharing.audio && " · " + t("소리 없음")}
            </span>
            <button type="button" onClick={stopRoomShare}>
              {t("공유 종료")}
            </button>
          </li>
        )}
        {shares.map((id) => {
          const on = watching?.participantId === id;
          return (
            <li key={id}>
              <MonitorUp size={18} aria-hidden="true" />
              <span>{t("{0}님이 화면을 공유하고 있어요", nickname(id))}</span>
              <button
                type="button"
                aria-label={t(
                  on ? "{0}님 화면 그만 보기" : "{0}님 화면 보기",
                  nickname(id),
                )}
                onClick={() => watchRoomShare(on ? undefined : id)}
              >
                {t(on ? "그만 보기" : "보기")}
              </button>
            </li>
          );
        })}
      </ul>
      {watching && (
        <SharedScreen
          key={watching.participantId}
          label={t("{0}님의 화면", nickname(watching.participantId))}
          audio={watching.audio}
        />
      )}
    </section>
  );
}
