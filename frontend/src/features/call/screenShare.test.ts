import { afterEach, expect, test, vi } from "vitest";
import {
  captureScreen,
  readShareSettings,
  saveShareSettings,
} from "./screenShare";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function track(settings = {}) {
  return { readyState: "live", stop: vi.fn(), getSettings: () => settings };
}

function stubDevices(audio?: ReturnType<typeof track>, supported = true) {
  const video = track();
  const getDisplayMedia = vi
    .fn<(options: DisplayMediaStreamOptions) => Promise<unknown>>()
    .mockResolvedValue({
      getVideoTracks: () => [video],
      getAudioTracks: () => (audio ? [audio] : []),
    });
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getDisplayMedia,
      getSupportedConstraints: () => ({ restrictOwnAudio: supported }),
    },
  });
  return { video, getDisplayMedia };
}

const settings = { resolution: "720p", frameRate: 30, audio: true } as const;

test("저장한 설정을 읽고, 저장값이 없거나 잘못됐으면 기본값을 쓴다", () => {
  expect(readShareSettings()).toEqual(settings);
  const saved = { resolution: "1080p", frameRate: 60, audio: false } as const;
  saveShareSettings(saved);
  expect(readShareSettings()).toEqual(saved);
  localStorage.setItem("pingpong.share.v1", '{"resolution":"1440p"}');
  expect(readShareSettings()).toEqual(settings);
});

test("꺼 둔 소리는 요청하지 않는다", async () => {
  const { getDisplayMedia } = stubDevices();
  const capture = await captureScreen({ ...settings, audio: false });
  expect(getDisplayMedia.mock.calls[0][0].audio).toBe(false);
  expect(capture.audio).toBeUndefined();
});

test("우리 앱 소리를 뺄 수 없는 브라우저에서는 소리를 요청하지 않는다", async () => {
  const { getDisplayMedia } = stubDevices(undefined, false);
  await captureScreen(settings);
  expect(getDisplayMedia.mock.calls[0][0].audio).toBe(false);
});

test.each([
  ["빠졌으면 보낸다", true],
  ["빠졌는지 알 수 없으면 멈추고 화면만 보낸다", undefined],
])("우리 앱 소리가 %s", async (_, restrictOwnAudio) => {
  const audio = track({ restrictOwnAudio });
  const { video } = stubDevices(audio);
  const capture = await captureScreen(settings);
  expect(capture.video).toBe(video);
  expect(video.stop).not.toHaveBeenCalled();
  expect(capture.audio).toBe(restrictOwnAudio ? audio : undefined);
  expect(audio.stop).toHaveBeenCalledTimes(restrictOwnAudio ? 0 : 1);
});
