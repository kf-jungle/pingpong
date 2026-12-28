import {
  Room,
  RoomEvent,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from "livekit-client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createLiveCall, type CallState } from "./liveCall";

const me = {
  participantId: "p_1",
  nickname: "나",
  speakLang: "en",
  listenLang: "en",
  interpretationOn: true,
};
const speaker = {
  ...me,
  participantId: "p_2",
  nickname: "상대",
  speakLang: "ko",
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test.each([
  ["사라지면", undefined, 1],
  ["0부터 다시 세면", 0, 0],
])(
  "통역음 수신 통계가 %s 다시 늘어날 때까지 원음을 끄지 않는다",
  async (_, reset, volumeAtSameCount) => {
    const on = vi.spyOn(Room.prototype, "on");
    let state!: CallState;
    createLiveCall(me, [me, speaker], (next) => {
      state = next;
    });
    const room = on.mock.contexts[0] as Room;
    room.remoteParticipants.set(speaker.participantId, {
      identity: speaker.participantId,
      isAgent: false,
      isSpeaking: false,
      setVolume: vi.fn(),
    } as unknown as RemoteParticipant);

    let packets: number | undefined;
    const track = {
      attach: vi.fn(),
      getRTCStatsReport: async () =>
        packets === undefined
          ? undefined
          : new Map([["1", { type: "inbound-rtp", packetsReceived: packets }]]),
    } as unknown as RemoteTrack;
    room.emit(RoomEvent.Connected);
    room.emit(
      RoomEvent.TrackSubscribed,
      track,
      { trackName: "interpretation:p_1" } as RemoteTrackPublication,
      { isAgent: true, attributes: {} } as unknown as RemoteParticipant,
    );
    const originalVolumeAfter = async (next: number | undefined) => {
      packets = next;
      await vi.advanceTimersByTimeAsync(1000);
      return state.volumes[speaker.participantId];
    };

    expect(await originalVolumeAfter(12)).toBe(1);
    expect(await originalVolumeAfter(reset)).toBe(1);
    // 사라졌다가 같은 값이면 늘지 않은 것이고, 0부터 다시 세어 같은 값이면 늘어난 것이다.
    expect(await originalVolumeAfter(12)).toBe(volumeAtSameCount);
    await originalVolumeAfter(60);
    expect(await originalVolumeAfter(70)).toBe(0);
  },
);
