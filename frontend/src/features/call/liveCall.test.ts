import {
  Room,
  RoomEvent,
  type RemoteAudioTrack,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from "livekit-client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useAudio } from "./audioSettings";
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
    const call = createLiveCall(me, [me, speaker], (next) => {
      state = next;
    });
    const room = on.mock.contexts[0] as Room;
    const original = vi.fn();
    room.remoteParticipants.set(speaker.participantId, {
      identity: speaker.participantId,
      isAgent: false,
      isSpeaking: false,
      setVolume: original,
    } as unknown as RemoteParticipant);

    let packets: number | undefined;
    const track = {
      kind: "audio",
      attach: vi.fn(),
      setVolume: vi.fn(),
      getRTCStatsReport: async () =>
        packets === undefined
          ? undefined
          : new Map([["1", { type: "inbound-rtp", packetsReceived: packets }]]),
    } as unknown as RemoteAudioTrack;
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
    call.setParticipantVolumes({ [speaker.participantId]: 175 });
    expect(original).toHaveBeenLastCalledWith(0);
    expect(track.setVolume).toHaveBeenLastCalledWith(1);
    call.setInterpretationEnabled(false);
    expect(original).toHaveBeenLastCalledWith(1.75);
    expect(state.volumes[speaker.participantId]).toBe(1);
    expect(state.interpretation).toBe("off");
    expect(track.setVolume).toHaveBeenLastCalledWith(0);
    call.setInterpretationEnabled(true);
    expect(state.volumes[speaker.participantId]).toBe(0);
    expect(track.setVolume).toHaveBeenLastCalledWith(1);
    expect(original).toHaveBeenLastCalledWith(0);
    call.setParticipants([{ ...speaker, speakLang: me.listenLang }]);
    expect(original).toHaveBeenLastCalledWith(1.75);
    call.setParticipantVolumes({ [speaker.participantId]: 200 });
    expect(original).toHaveBeenLastCalledWith(2);
    call.setParticipantVolumes({ [speaker.participantId]: 0 });
    expect(original).toHaveBeenLastCalledWith(0);
    expect(track.setVolume).toHaveBeenLastCalledWith(1);
    expect(state.volumes[speaker.participantId]).toBe(1);
  },
);

test("내 통역 트랙만 증폭하고 중복 구독과 재연결에서 음량을 유지한다", () => {
  const on = vi.spyOn(Room.prototype, "on");
  const call = createLiveCall(me, [me, speaker], vi.fn());
  const room = on.mock.contexts[0] as Room;
  expect(room.options.webAudioMix).toBe(true);
  const audio = () => ({
    kind: "audio",
    attach: vi.fn(),
    detach: vi.fn(),
    setVolume: vi.fn(),
  });
  const worker = {
    isAgent: true,
    attributes: {},
  } as unknown as RemoteParticipant;
  const mine = { trackName: "interpretation:p_1" } as RemoteTrackPublication;
  const first = audio(),
    other = audio(),
    next = audio();
  const subscribe = (track: ReturnType<typeof audio>, publication = mine) =>
    room.emit(
      RoomEvent.TrackSubscribed,
      track as unknown as RemoteTrack,
      publication,
      worker,
    );

  call.setInterpretationVolume(150);
  subscribe(other, {
    trackName: "interpretation:p_2",
  } as RemoteTrackPublication);
  subscribe(first);
  subscribe(first);
  expect(other.attach).not.toHaveBeenCalled();
  expect(other.setVolume).not.toHaveBeenCalled();
  expect(first.attach).toHaveBeenCalledTimes(1);
  expect(first.setVolume).toHaveBeenLastCalledWith(1.5);
  call.setInterpretationVolume(0);
  expect(first.setVolume).toHaveBeenLastCalledWith(0);
  room.emit(
    RoomEvent.TrackUnsubscribed,
    first as unknown as RemoteTrack,
    mine,
    worker,
  );
  expect(first.detach).toHaveBeenCalledOnce();
  subscribe(next);
  expect(next.setVolume).toHaveBeenLastCalledWith(0);
  call.setInterpretationVolume(200);
  expect(next.setVolume).toHaveBeenLastCalledWith(2);
  call.setInterpretationEnabled(false);
  expect(next.setVolume).toHaveBeenLastCalledWith(0);
  const reconnected = audio();
  room.emit(RoomEvent.Reconnected);
  subscribe(reconnected);
  expect(reconnected.setVolume).toHaveBeenLastCalledWith(0);
  call.setInterpretationEnabled(true);
  expect(reconnected.setVolume).toHaveBeenLastCalledWith(2);
  expect(first.setVolume).toHaveBeenLastCalledWith(0);
});

test("통화 오버레이는 현재 참여자의 자막만 받고 재연결 시 지운다", () => {
  vi.stubGlobal("pingpongOverlay", vi.fn());
  try {
    const on = vi.spyOn(Room.prototype, "on");
    let state!: CallState;
    const call = createLiveCall(me, [me, speaker], (next) => {
      state = next;
    });
    const room = on.mock.contexts[0] as Room;
    const worker = { isAgent: true } as RemoteParticipant;
    function send(id: string) {
      room.emit(
        RoomEvent.DataReceived,
        new TextEncoder().encode(
          JSON.stringify({
            participant_id: id,
            utterance_id: "sample",
            stage: "translation",
            text: "왼쪽",
          }),
        ),
        worker,
        undefined,
        "speech.v1",
      );
    }
    call.setParticipants([me, speaker]);
    send("gone");
    expect(state.overlay?.lines).toEqual([]);
    send(speaker.participantId);
    expect(state.overlay?.lines).toEqual([
      [speaker.nickname, "", "왼쪽", "", speaker.participantId],
    ]);
    room.emit(RoomEvent.Reconnecting);
    expect(state.overlay?.lines).toEqual([]);
    send(speaker.participantId);
    call.setParticipants([me]);
    expect(state.overlay?.lines).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
  }
});

test("마이크 테스트 동안 원음과 통역음을 끄고 종료하면 현재 음량을 복구한다", () => {
  const on = vi.spyOn(Room.prototype, "on");
  const call = createLiveCall(me, [me, speaker], () => {});
  const room = on.mock.contexts[0] as Room;
  const original = vi.fn();
  room.remoteParticipants.set(speaker.participantId, {
    identity: speaker.participantId,
    isAgent: false,
    isSpeaking: false,
    setVolume: original,
  } as unknown as RemoteParticipant);
  const translation = vi.fn();
  room.emit(RoomEvent.Connected);
  try {
    call.setParticipantVolumes({ [speaker.participantId]: 50 });
    call.setInterpretationVolume(150);
    useAudio.setState({ monitoring: true });
    room.emit(
      RoomEvent.TrackSubscribed,
      {
        kind: "audio",
        attach: vi.fn(),
        setVolume: translation,
      } as unknown as RemoteAudioTrack,
      { trackName: "interpretation:p_1" } as RemoteTrackPublication,
      { isAgent: true, attributes: {} } as unknown as RemoteParticipant,
    );
    useAudio.setState({ listen: 40 });
    expect(original).toHaveBeenLastCalledWith(0);
    expect(translation).toHaveBeenLastCalledWith(0);
    useAudio.setState({ monitoring: false });
    expect(original).toHaveBeenLastCalledWith(0.2);
    expect(translation.mock.lastCall?.[0]).toBeCloseTo(0.6);
  } finally {
    room.emit(RoomEvent.Disconnected);
    useAudio.setState({ monitoring: false, listen: 100 });
  }
});
