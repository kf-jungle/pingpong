import {
  Room,
  RoomEvent,
  Track,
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
      getTrackPublication: () => undefined,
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
      { trackName: "interpretation:p_1:p_2" } as RemoteTrackPublication,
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
    expect(track.setVolume).toHaveBeenLastCalledWith(1.75);
    call.setInterpretationEnabled(false);
    expect(original).toHaveBeenLastCalledWith(1.75);
    expect(state.volumes[speaker.participantId]).toBe(1);
    expect(state.interpretation).toBe("off");
    expect(track.setVolume).toHaveBeenLastCalledWith(0);
    call.setInterpretationEnabled(true);
    expect(state.volumes[speaker.participantId]).toBe(0);
    expect(track.setVolume).toHaveBeenLastCalledWith(1.75);
    expect(original).toHaveBeenLastCalledWith(0);
    call.setParticipants([{ ...speaker, speakLang: me.listenLang }]);
    expect(original).toHaveBeenLastCalledWith(1.75);
    call.setParticipantVolumes({ [speaker.participantId]: 200 });
    expect(original).toHaveBeenLastCalledWith(2);
    call.setParticipantVolumes({ [speaker.participantId]: 0 });
    expect(original).toHaveBeenLastCalledWith(0);
    expect(track.setVolume).toHaveBeenLastCalledWith(0);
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
  const mine = {
    trackName: "interpretation:p_1:p_2",
  } as RemoteTrackPublication;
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
    trackName: "interpretation:p_2:p_1",
  } as RemoteTrackPublication);
  // 옛 워커의 이름은 누구 말인지 알 수 없어 받지 않는다. 그동안은 원음이 들린다.
  subscribe(other, {
    trackName: "interpretation:p_1",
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

test("음성 명령의 답은 내 것만 받고 통역을 끄거나 상대를 줄여도 그대로 들린다", async () => {
  const live = groupCall([speaker]);
  const subscribe = (trackName: string) => {
    const track = {
      kind: "audio",
      attach: vi.fn(),
      detach: vi.fn(),
      setVolume: vi.fn(),
    };
    const emit = (
      event: RoomEvent.TrackSubscribed | RoomEvent.TrackUnsubscribed,
    ) =>
      live.room.emit(
        event,
        track as unknown as RemoteAudioTrack,
        { trackName } as RemoteTrackPublication,
        live.worker as unknown as RemoteParticipant,
      );
    emit(RoomEvent.TrackSubscribed);
    return { ...track, emit };
  };
  try {
    const other = subscribe("agent:p_2");
    expect(other.attach).not.toHaveBeenCalled();

    const reply = subscribe("agent:p_1");
    reply.emit(RoomEvent.TrackSubscribed);
    expect(reply.attach).toHaveBeenCalledOnce();
    live.call.setInterpretationVolume(50);
    live.call.setInterpretationEnabled(false);
    live.call.setParticipantVolumes({ p_2: 0 });
    expect(reply.setVolume).toHaveBeenLastCalledWith(1);
    // 답 트랙을 상대의 통역음으로 세면 통역이 없는데도 원음을 끈다.
    live.call.setInterpretationEnabled(true);
    live.call.setParticipantVolumes({ p_2: 100 });
    await live.seconds(2);
    expect(live.original("p_2")).toBe(1);

    useAudio.setState({ deafened: true });
    expect(reply.setVolume).toHaveBeenLastCalledWith(0);
    useAudio.setState({ deafened: false });
    expect(reply.setVolume).toHaveBeenLastCalledWith(1);

    reply.emit(RoomEvent.TrackUnsubscribed);
    expect(reply.detach).toHaveBeenCalledOnce();
    const count = reply.setVolume.mock.calls.length;
    live.call.setInterpretationVolume(100);
    expect(reply.setVolume).toHaveBeenCalledTimes(count);
  } finally {
    useAudio.setState({ deafened: false });
    live.room.emit(RoomEvent.Disconnected);
  }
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
    getTrackPublication: () => undefined,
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
      { trackName: "interpretation:p_1:p_2" } as RemoteTrackPublication,
      { isAgent: true, attributes: {} } as unknown as RemoteParticipant,
    );
    useAudio.setState({ listen: 40 });
    expect(original).toHaveBeenLastCalledWith(0);
    expect(translation).toHaveBeenLastCalledWith(0);
    useAudio.setState({ monitoring: false });
    expect(original).toHaveBeenLastCalledWith(0.2);
    // 팀원 50% × 통역 150% × 스피커 40%
    expect(translation.mock.lastCall?.[0]).toBeCloseTo(0.3);
  } finally {
    room.emit(RoomEvent.Disconnected);
    useAudio.setState({ monitoring: false, listen: 100 });
  }
});

const ja = { participantId: "p_3", nickname: "셋째", speakLang: "ja" };
const zh = { participantId: "p_4", nickname: "넷째", speakLang: "zh" };

/** 상대마다 원음 음량, 통역 트랙과 받은 패킷을 따로 다루는 통화 */
function groupCall(others = [speaker, ja, zh]) {
  const on = vi.spyOn(Room.prototype, "on");
  let state!: CallState;
  const call = createLiveCall(me, [me, ...others], (next) => {
    state = next;
  });
  const room = on.mock.contexts[0] as Room;
  const speaking = new Set<string>();
  const originals: Record<string, ReturnType<typeof vi.fn>> = {};
  const flowing = new Set<string>();
  const tracks: Record<
    string,
    { setVolume: ReturnType<typeof vi.fn>; end: () => void }
  > = {};
  const worker = {
    isAgent: true,
    attributes: {} as Record<string, string>,
  };
  function enter(id: string) {
    originals[id] = vi.fn();
    room.remoteParticipants.set(id, {
      identity: id,
      isAgent: false,
      get isSpeaking() {
        return speaking.has(id);
      },
      getTrackPublication: () => undefined,
      setVolume: originals[id],
    } as unknown as RemoteParticipant);
  }
  function publish(id: string) {
    let packets = 0;
    const setVolume = vi.fn();
    const track = {
      kind: "audio",
      attach: vi.fn(),
      detach: vi.fn(),
      setVolume,
      getRTCStatsReport: async () => {
        if (flowing.has(id)) packets += 50;
        return new Map([
          ["1", { type: "inbound-rtp", packetsReceived: packets }],
        ]);
      },
    } as unknown as RemoteAudioTrack;
    const publication = {
      trackName: `interpretation:${me.participantId}:${id}`,
    } as RemoteTrackPublication;
    flowing.add(id);
    room.emit(
      RoomEvent.TrackSubscribed,
      track,
      publication,
      worker as unknown as RemoteParticipant,
    );
    tracks[id] = {
      setVolume,
      end: () =>
        room.emit(
          RoomEvent.TrackUnsubscribed,
          track,
          publication,
          worker as unknown as RemoteParticipant,
        ),
    };
  }
  for (const { participantId } of others) enter(participantId);
  room.emit(RoomEvent.Connected);
  return {
    call,
    room,
    speaking,
    flowing,
    worker,
    tracks,
    enter,
    publish,
    state: () => state,
    original: (id: string) => originals[id].mock.lastCall?.[0],
    translated: (id: string) => tracks[id].setVolume.mock.lastCall?.[0],
    seconds: (count: number) => vi.advanceTimersByTimeAsync(count * 1000),
  };
}

test("네 명이 겹쳐 말해도 한 사람의 원음과 통역음만 줄이거나 끈다", async () => {
  const live = groupCall();
  for (const id of ["p_2", "p_3", "p_4"]) live.publish(id);
  await live.seconds(2);
  for (const id of ["p_2", "p_3", "p_4"]) live.speaking.add(id);
  live.call.setParticipantVolumes({ p_2: 0, p_3: 40 });
  expect(["p_2", "p_3", "p_4"].map(live.translated)).toEqual([0, 0.4, 1]);
  expect(["p_2", "p_3", "p_4"].map(live.original)).toEqual([0, 0, 0]);
  // 음소거해도 통역이 끊긴 것으로 바뀌지 않는다.
  expect(live.state().volumes).toEqual({ p_2: 0, p_3: 0, p_4: 0 });
  live.call.setInterpretationEnabled(false);
  expect(["p_2", "p_3", "p_4"].map(live.original)).toEqual([0, 0.4, 1]);
  expect(["p_2", "p_3", "p_4"].map(live.translated)).toEqual([0, 0, 0]);
});

test("한 사람의 통역 트랙만 끊기면 그 사람만 원음으로 바꾸고 바로 실패로 알린다", async () => {
  const live = groupCall();
  for (const id of ["p_2", "p_3", "p_4"]) live.publish(id);
  await live.seconds(2);
  expect(live.state().interpretation).toBe("ok");
  live.flowing.delete("p_3");
  await live.seconds(4);
  expect(live.state().volumes).toEqual({ p_2: 0, p_3: 1, p_4: 0 });
  expect(live.original("p_3")).toBe(1);
  expect(live.state().interpretation).toBe("failed");
  live.tracks.p_4.end();
  expect(live.state().volumes).toEqual({ p_2: 0, p_3: 1, p_4: 1 });
});

test("준비 시간은 사람마다 세어 나중에 들어온 사람을 고장으로 알리지 않는다", async () => {
  const live = groupCall([speaker]);
  live.publish("p_2");
  await live.seconds(20);
  expect(live.state().interpretation).toBe("ok");
  live.enter("p_3");
  live.call.setParticipants([me, speaker, ja]);
  expect(live.state().interpretation).toBe("preparing");
  await live.seconds(14);
  expect(live.state().interpretation).toBe("preparing");
  await live.seconds(2);
  expect(live.state().interpretation).toBe("failed");
  live.publish("p_3");
  await live.seconds(2);
  expect(live.state().interpretation).toBe("ok");
});

test("듣기를 끄면 원음과 통역음이 모두 멈추고 마이크와 고른 음량은 그대로다", async () => {
  const live = groupCall([speaker, ja]);
  const microphone = vi.fn();
  live.room.localParticipant.setMicrophoneEnabled = microphone;
  live.publish("p_2");
  await live.seconds(2);
  live.call.setParticipantVolumes({ p_2: 150, p_3: 60 });
  try {
    useAudio.setState({ deafened: true });
    expect([live.translated("p_2"), live.original("p_3")]).toEqual([0, 0]);
    // 끈 동안 들어온 통역음과 바꾼 음량도 들리지 않는다.
    live.publish("p_3");
    live.call.setParticipantVolumes({ p_2: 150, p_3: 80 });
    expect([live.translated("p_3"), live.original("p_3")]).toEqual([0, 0]);
    useAudio.setState({ deafened: false });
    expect([live.translated("p_2"), live.original("p_3")]).toEqual([1.5, 0.8]);
    expect(microphone).not.toHaveBeenCalled();
  } finally {
    useAudio.setState({ deafened: false });
    live.room.emit(RoomEvent.Disconnected);
  }
});

test("원음 비율은 통역음으로 듣는 언어에만 쓰고 통역되지 않는 원음은 줄이지 않는다", async () => {
  const live = groupCall([speaker, ja]);
  live.publish("p_2");
  await live.seconds(2);
  expect([live.original("p_2"), live.translated("p_2")]).toEqual([0, 1]);
  live.call.setOriginalVolumes({ ko: 30, ja: 30 });
  expect(live.original("p_2")).toBeCloseTo(0.3);
  expect(live.translated("p_2")).toBe(1);
  expect(live.original("p_3")).toBe(1);
  // 함께 들어도 통역음으로 대신 듣는 상태는 유지한다.
  expect(live.state().volumes.p_2).toBe(0);
  live.call.setParticipantVolumes({ p_2: 50 });
  expect(live.original("p_2")).toBeCloseTo(0.15);
  live.call.setOriginalVolumes({ ko: 0 });
  expect(live.original("p_2")).toBe(0);
});

test("같은 언어로 말하는 사람은 다른 사람의 통역과 상관없이 원음으로 한 번만 듣는다", async () => {
  const same = { ...speaker, participantId: "p_5", speakLang: "en" };
  const live = groupCall([speaker, same]);
  live.publish("p_2");
  await live.seconds(2);
  live.call.setOriginalVolumes({ en: 30 });
  expect(live.state().volumes).toEqual({ p_2: 0, p_5: 1 });
  expect(live.original("p_5")).toBe(1);
  expect(live.state().interpretation).toBe("ok");
});

test("듣는 언어를 바꾸는 동안 어느 상대도 무음이 되지 않는다", async () => {
  const same = { ...speaker, participantId: "p_5", speakLang: "en" };
  const live = groupCall([speaker, same]);
  live.publish("p_2");
  await live.seconds(20);
  live.speaking.add("p_2");
  live.call.setListenLang("ko");
  // 이제 같은 언어인 사람은 바로 원음이고, 워커가 마저 보내는 이전 말도 끝까지 들린다.
  expect([live.original("p_2"), live.translated("p_2")]).toEqual([1, 1]);
  // 새로 통역이 필요한 사람은 트랙이 올 때까지 원음이고, 고장이 아니라 준비 중이다.
  expect(live.original("p_5")).toBe(1);
  expect(live.state().interpretation).toBe("preparing");
  live.tracks.p_2.end();
  expect(live.original("p_2")).toBe(1);
  live.publish("p_5");
  await live.seconds(2);
  expect([live.original("p_5"), live.translated("p_5")]).toEqual([0, 1]);
  expect(live.state().interpretation).toBe("ok");
  // 통역이 계속 필요한 언어로 바꾸면 같은 트랙으로 이어 듣는다.
  live.call.setListenLang("ja");
  expect([live.original("p_5"), live.translated("p_5")]).toEqual([0, 1]);
  // 새 언어로는 통역하지 못한다고 워커가 알리면 원음으로 돌아온다.
  live.worker.attributes["interpretation_failed:p_5"] = "ja";
  await live.seconds(1);
  expect(live.original("p_5")).toBe(1);
  // 이미 고장 난 통역은 언어를 바꿔도 준비 중으로 숨기지 않는다.
  live.tracks.p_5.end();
  live.call.setListenLang("zh");
  expect(live.state().interpretation).toBe("failed");
});

test("상대가 말하는 언어를 바꿔도 하던 말은 원음으로 끝까지 듣는다", async () => {
  const live = groupCall([{ ...speaker, speakLang: "en" }]);
  await live.seconds(20);
  live.speaking.add("p_2");
  live.call.setParticipants([me, speaker]);
  expect(live.state().interpretation).toBe("preparing");
  live.publish("p_2");
  await live.seconds(3);
  // 말하는 중에 통역이 들어왔다. 이 말은 통역되지 않으므로 원음을 끊지 않는다.
  expect(live.original("p_2")).toBe(1);
  const speak = (on: boolean) => {
    if (on) live.speaking.add("p_2");
    else live.speaking.delete("p_2");
    live.room.emit(RoomEvent.ActiveSpeakersChanged, []);
  };
  // 잠깐 쉬었다 이어 가면 워커에게는 같은 말이라 통역음이 없다.
  speak(false);
  await live.seconds(0.4);
  speak(true);
  await live.seconds(3);
  expect(live.original("p_2")).toBe(1);
  speak(false);
  await live.seconds(0.5);
  expect([live.original("p_2"), live.translated("p_2")]).toEqual([0, 1]);
  live.speaking.add("p_2");
  live.call.setParticipants([me, { ...speaker, speakLang: "en" }]);
  expect(live.original("p_2")).toBe(1);
  expect(live.state().interpretation).toBe("off");
});

test("음소거한 사람이 나가도 남은 통역음이 다시 커지지 않는다", async () => {
  const live = groupCall([speaker]);
  live.publish("p_2");
  await live.seconds(2);
  live.call.setParticipantVolumes({ p_2: 0 });
  live.room.remoteParticipants.delete("p_2");
  live.call.setParticipants([me]);
  live.call.setParticipantVolumes({});
  expect(live.translated("p_2")).toBe(0);
});

function screenTrack() {
  return Object.assign(new EventTarget(), {
    readyState: "live",
    stop: vi.fn(),
  }) as unknown as MediaStreamTrack;
}
const encoding = {
  maxBitrate: 2_000_000,
  maxFramerate: 30,
  priority: "low",
} as const;

test("공유한 화면과 소리는 보기를 누른 동안에만 받고 마이크 수신은 건드리지 않는다", () => {
  const on = vi.spyOn(Room.prototype, "on");
  let state!: CallState;
  const call = createLiveCall(me, [me, speaker], (next) => {
    state = next;
  });
  const room = on.mock.contexts[0] as Room;
  const publication = () => {
    const attached: unknown[] = [];
    const shared = {
      isDesired: true,
      setSubscribed: vi.fn((wanted: boolean) => {
        shared.isDesired = wanted;
      }),
      track: {
        attachedElements: attached,
        attach: vi.fn((element: unknown) => attached.push(element)),
        detach: vi.fn(() => attached.splice(0)),
      },
    };
    return shared;
  };
  const screen = publication();
  const sound = publication();
  const mic = publication();
  const setVolume = vi.fn();
  const sharer = {
    identity: speaker.participantId,
    isAgent: false,
    isSpeaking: false,
    isScreenShareEnabled: true,
    setVolume,
    getTrackPublication: (source: Track.Source) =>
      ({
        [Track.Source.ScreenShare as string]: screen,
        [Track.Source.ScreenShareAudio]: sound,
        [Track.Source.Microphone]: mic,
      })[source],
  };
  room.remoteParticipants.set(
    speaker.participantId,
    sharer as unknown as RemoteParticipant,
  );
  vi.spyOn(room, "state", "get").mockReturnValue("connected" as never);
  const published = () =>
    room.emit(
      RoomEvent.TrackPublished,
      screen as unknown as RemoteTrackPublication,
      sharer as unknown as RemoteParticipant,
    );

  published();
  expect(state.shares).toEqual([speaker.participantId]);
  expect(state.watching).toBeUndefined();
  expect([screen.isDesired, sound.isDesired]).toEqual([false, false]);
  expect(sound.track.attach).not.toHaveBeenCalled();

  const element = {} as HTMLVideoElement;
  call.watch(speaker.participantId);
  call.setScreen(element);
  call.setShareVolume(50);
  expect([screen.isDesired, sound.isDesired]).toEqual([true, true]);
  expect(screen.track.attachedElements).toEqual([element]);
  expect(sound.track.attachedElements).toHaveLength(1);
  expect(setVolume).toHaveBeenCalledWith(0.5, Track.Source.ScreenShareAudio);
  expect(state.watching).toEqual({
    participantId: speaker.participantId,
    audio: true,
  });

  call.watch();
  expect([screen.isDesired, sound.isDesired]).toEqual([false, false]);
  expect(sound.track.attachedElements).toHaveLength(0);
  expect(state.shares).toEqual([speaker.participantId]);

  call.watch(speaker.participantId);
  sharer.isScreenShareEnabled = false;
  published();
  expect(state.watching).toBeUndefined();
  expect(sound.isDesired).toBe(false);
  expect(mic.setSubscribed).not.toHaveBeenCalled();
});

test("공유를 끝내면 영상과 소리를 함께 멈추고, 송출하는 사이에 끝내도 남기지 않는다", async () => {
  const on = vi.spyOn(Room.prototype, "on");
  let state!: CallState;
  const call = createLiveCall(me, [me], (next) => {
    state = next;
  });
  const local = (on.mock.contexts[0] as Room).localParticipant;
  const publish = vi
    .spyOn(local, "publishTrack")
    .mockResolvedValue({} as never);
  const unpublish = vi
    .spyOn(local, "unpublishTrack")
    .mockResolvedValue(undefined);

  const video = screenTrack();
  const audio = screenTrack();
  expect(await call.startShare({ video, audio, encoding })).toBe(true);
  expect(publish.mock.calls.map(([, options]) => options?.source)).toEqual([
    Track.Source.ScreenShare,
    Track.Source.ScreenShareAudio,
  ]);
  expect(state.sharing).toEqual({ audio: true });
  // 공유하던 창을 닫으면 영상만 끝나므로 소리도 우리가 멈춰야 한다.
  video.dispatchEvent(new Event("ended"));
  expect(audio.stop).toHaveBeenCalled();
  expect(state.sharing).toBeUndefined();
  await vi.advanceTimersByTimeAsync(0);
  expect(unpublish.mock.calls.map(([track]) => track)).toEqual([video, audio]);

  let finish!: () => void;
  publish.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = () => resolve({} as never);
    }),
  );
  const late = screenTrack();
  unpublish.mockClear();
  const starting = call.startShare({ video: late, encoding });
  await call.stopShare();
  expect(late.stop).toHaveBeenCalled();
  unpublish.mockClear();
  finish();
  expect(await starting).toBe(false);
  expect(unpublish).toHaveBeenCalledWith(late, true);
  expect(state.sharing).toBeUndefined();
});

test("공유 소리만 실패하면 영상은 유지하고, 영상이 실패하면 둘 다 멈춘다", async () => {
  const on = vi.spyOn(Room.prototype, "on");
  let state!: CallState;
  const call = createLiveCall(me, [me], (next) => {
    state = next;
  });
  const local = (on.mock.contexts[0] as Room).localParticipant;
  vi.spyOn(local, "unpublishTrack").mockResolvedValue(undefined);
  const publish = vi.spyOn(local, "publishTrack");

  publish.mockResolvedValueOnce({} as never).mockRejectedValueOnce(Error());
  const video = screenTrack();
  const audio = screenTrack();
  expect(await call.startShare({ video, audio, encoding })).toBe(false);
  expect(state.sharing).toEqual({ audio: false });
  expect(audio.stop).toHaveBeenCalled();
  expect(video.stop).not.toHaveBeenCalled();
  await call.stopShare();

  publish.mockRejectedValueOnce(Error());
  const next = { video: screenTrack(), audio: screenTrack(), encoding };
  await expect(call.startShare(next)).rejects.toThrow();
  expect(next.video.stop).toHaveBeenCalled();
  expect(next.audio.stop).toHaveBeenCalled();
  expect(state.sharing).toBeUndefined();
});

test("호출 키는 내 마이크가 켜졌을 때 한 워커에게 현재 연결과 호출 시각만 보낸다", async () => {
  const { default: contract } =
    await import("../../../../contracts/call/agent-wake.json");
  const { call, room } = groupCall();
  const performRpc = vi.fn().mockResolvedValue(contract.responses[0]);
  Object.defineProperties(room.localParticipant, {
    sid: { value: contract.payload.participant_sid, configurable: true },
    performRpc: { value: performRpc, configurable: true },
    isMicrophoneEnabled: { value: false, configurable: true },
  });
  room.remoteParticipants.set("worker", {
    identity: "worker",
    isAgent: true,
  } as RemoteParticipant);
  expect(await call.wakeAgent()).toBe("unavailable");
  expect(performRpc).not.toHaveBeenCalled();
  Object.defineProperty(room.localParticipant, "isMicrophoneEnabled", {
    value: true,
  });
  const clock = vi
    .spyOn(Date, "now")
    .mockReturnValue(contract.payload.sent_at_ms);
  try {
    expect(await call.wakeAgent()).toBe("ready");
  } finally {
    clock.mockRestore();
  }
  expect(performRpc).toHaveBeenCalledWith({
    method: contract.method,
    payload: JSON.stringify(contract.payload),
    destinationIdentity: "worker",
    responseTimeout: 8000,
  });
  room.remoteParticipants.delete("worker");
  expect(await call.wakeAgent()).toBe("unavailable");
  room.emit(RoomEvent.Disconnected);
});
