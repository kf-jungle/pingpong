import { z } from "zod";

const schema = z.object({
  resolution: z.enum(["720p", "1080p"]),
  frameRate: z.union([z.literal(30), z.literal(60)]),
  audio: z.boolean(),
});
export type ShareSettings = z.infer<typeof schema>;
export type ScreenCapture = {
  video: MediaStreamTrack;
  audio?: MediaStreamTrack;
  encoding: { maxBitrate: number; maxFramerate: number; priority: "low" };
};

const key = "pingpong.share.v1";
const defaults: ShareSettings = {
  resolution: "720p",
  frameRate: 30,
  audio: true,
};
const sizes = { "720p": [1280, 720], "1080p": [1920, 1080] } as const;
// 30프레임은 LiveKit 기본값이다. 60프레임은 기본값이 없어 시작값으로 정했다. 잰 전송량은 docs/features/PP-90.md에 있다.
const bitrates = {
  "720p": { 30: 2_000_000, 60: 4_000_000 },
  "1080p": { 30: 5_000_000, 60: 8_000_000 },
};

export function readShareSettings(): ShareSettings {
  try {
    return schema.parse(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return defaults;
  }
}

export function saveShareSettings(settings: ShareSettings) {
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    console.warn("화면 공유 설정을 저장하지 못했습니다.");
  }
}

/** 지금 데스크톱 앱은 화면과 전체 화면 권한을 거절한다. 둘 다 허용하는 앱만 이 값을 알린다. */
function desktopBlocked() {
  return !!window.pingpongDesktop && !window.pingpongDesktop.screenShare;
}

/** iPhone처럼 영상이 아닌 요소를 전체 화면으로 열 수 없는 곳에서는 false다. */
export function fullscreenSupported() {
  return !!document.fullscreenEnabled && !desktopBlocked();
}

/** 공유를 시작할 수 없는 이유. 시작할 수 있으면 빈 문자열이다. */
export function shareUnavailable() {
  if (desktopBlocked())
    return "데스크톱 앱에서는 아직 화면을 공유할 수 없어요. 웹에서 공유해 주세요.";
  return typeof navigator.mediaDevices?.getDisplayMedia === "function"
    ? ""
    : "이 브라우저에서는 화면을 공유할 수 없어요.";
}

/** 우리 앱이 내는 소리를 뺄 수 없으면 팀원 목소리와 통역음이 되돌아가므로 소리를 보내지 않는다. */
export function shareAudioSupported() {
  const supported: MediaTrackSupportedConstraints & {
    restrictOwnAudio?: boolean;
  } = navigator.mediaDevices?.getSupportedConstraints?.() ?? {};
  return !!supported.restrictOwnAudio;
}

export function stopCapture({ video, audio }: ScreenCapture) {
  video.stop();
  audio?.stop();
}

/** 브라우저가 화면을 고르는 창을 띄운다. 버튼을 누른 직후에 기다리는 일 없이 불러야 한다. */
export async function captureScreen({
  resolution,
  frameRate,
  audio,
}: ShareSettings): Promise<ScreenCapture> {
  const [width, height] = sizes[resolution];
  const withAudio = audio && shareAudioSupported();
  const options = {
    video: {
      width: { max: width },
      height: { max: height },
      frameRate: { max: frameRate },
    },
    audio: withAudio && {
      restrictOwnAudio: true,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    systemAudio: withAudio ? "include" : "exclude",
    ...(withAudio && { windowAudio: "system" }),
    // 고른 화면만 나가야 하므로 공유 중에 다른 탭으로 바꾸는 기능은 쓰지 않는다.
    surfaceSwitching: "exclude",
    selfBrowserSurface: "exclude",
  };
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  const [video] = stream.getVideoTracks();
  const [sound] = stream.getAudioTracks();
  const settings: (MediaTrackSettings & { restrictOwnAudio?: boolean }) | null =
    sound?.getSettings() ?? null;
  const clean = sound?.readyState === "live" && settings?.restrictOwnAudio;
  if (!clean) sound?.stop();
  return {
    video,
    ...(clean && { audio: sound }),
    // 업로드가 부족하면 음성보다 영상을 먼저 줄인다.
    encoding: {
      maxBitrate: bitrates[resolution][frameRate],
      maxFramerate: frameRate,
      priority: "low",
    },
  };
}
