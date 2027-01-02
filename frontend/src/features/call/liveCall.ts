import {
  captionBuffer,
  receiveSpeech,
  captionLines,
  speakerLines,
} from "./overlay";
import {
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  isAudioTrack,
  type RemoteAudioTrack,
  type RemoteParticipant,
  type RemoteTrack,
} from "livekit-client";

import { captureSpeech } from "../voice/captureSpeech";
import {
  bindAudio,
  microphone,
  microphoneDelayMs,
  callVolume,
} from "./audioSettings";
import {
  clientName,
  createSoundMeter,
  openAudioContext,
  outputTimestamp,
  webVersion,
  type SoundMeter,
} from "./soundMeter";
export type CallParticipant = {
  participantId: string;
  nickname: string;
  speakLang: string;
  listenLang: string;
  interpretationOn: boolean;
};
export type CallState = {
  participantSid?: string;
  connection: `${ConnectionState}`;
  micOn: boolean;
  overlay?: { speakers: string[][]; lines: string[][] };
  /** 언어가 다른 상대의 말을 통역음으로 듣는지. 통역할 상대가 없거나 내가 통역을 끄면 off다. */
  interpretation: "ok" | "preparing" | "failed" | "off";
  /** 브라우저가 자동 재생을 막아 소리가 안 나는지 */
  soundBlocked: boolean;
  speaking: string[];
  /** 방에 있는 상대를 원음으로 듣는지. 통역음으로 대신 듣는 동안에는 0이고, 원음을 함께 듣는 비율은 넣지 않는다. */
  volumes: Record<string, number>;
};
type Speaker = { nickname?: string; avatarUrl?: string } & Pick<
  CallParticipant,
  "participantId" | "speakLang"
>;
type Reception = {
  speakerId: string;
  worker: RemoteParticipant;
  packets: number;
  grewAt: number;
  live: boolean;
  meter?: SoundMeter;
};

const CHECK_MS = 1000;
// 워커가 살아 있으면 무음이어도 최대 0.5초 간격으로 패킷이 왔다(실측). 점검 시각이 조금 밀려도 세 번째에 걸리도록 3초보다 짧게 둔다.
const STALL_MS = 2500;
// 워커가 방에 들어와 통역음을 보내기까지 로컬에서 7초쯤 걸렸다. 그동안은 고장이라고 알리지 않는다.
const PREPARE_MS = 15000;
// 워커는 0.5초 조용해야 말이 끝났다고 본다. LiveKit은 0.3초만 쉬어도 0.4초 동안 말하지 않는다고 알리므로(로컬 실측) 더 기다린다.
const QUIET_MS = 500;
// 통역음이 이만큼 지나도 들리지 않으면 재생되지 않은 것으로 답한다. 임시값이다.
const SILENT_MS = 3000;

export function createLiveCall(
  me: Omit<CallParticipant, "nickname" | "speakLang">,
  participants: Speaker[],
  onChange: (state: CallState) => void,
) {
  // HTML 오디오 요소의 음량 상한은 100%다. 참여자별 원음과 통역음을 별도로 키울 수 있게 한다.
  const room = new Room({ webAudioMix: true });
  let personalVolumes: Record<string, number> = {};
  let originalVolumes: Record<string, number> = {};
  let listenLang = me.listenLang;
  let interpretationEnabled = me.interpretationOn;
  let interpretationGain = 1;
  const captions = captionBuffer();
  let people = participants;
  let speakLangs = byParticipant(participants);
  // 워커가 죽고 새로 들어오면 죽은 워커의 트랙이 20초쯤 함께 남아 있으므로 트랙마다 따로 본다.
  const receptions = new Map<RemoteAudioTrack, Reception>();
  let volumes: CallState["volumes"] = {};
  let timer: ReturnType<typeof setInterval> | undefined;
  // 통역이 필요한 상대마다 언제까지 준비 중으로 볼지. 한 번 들린 뒤에는 0이다.
  let preparingUntil = new Map<string, number>();
  // 상대마다 조용해진 시각. 말하는 중이면 Infinity다.
  let quietSince = new Map<string, number>();
  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  // 통화하는 동안에만 있다. 측정할 수 없는 환경이면 SDK가 만든 것으로 재생만 한다.
  let context: AudioContext | undefined;
  let microphoneMeter: SoundMeter | undefined;

  // 사용자가 0%로 맞춰도 통역 대체 상태(volumes)까지 바뀌면 안 되므로 음량은 따로 곱한다.
  function speakerGain(speakerId: string) {
    const percent = Object.hasOwn(personalVolumes, speakerId)
      ? personalVolumes[speakerId]
      : 100;
    return (percent / 100) * callVolume();
  }

  // 원음으로 듣는 동안에도 내 통역 트랙과 사용자가 고른 음량은 유지한다.
  // 언어를 바꿔 필요 없어진 트랙도 워커가 하던 말을 마치고 거둘 때까지 들려준다.
  function applyGains() {
    for (const [track, { speakerId }] of receptions)
      track.setVolume(interpretedVolume(speakerId));
  }

  function interpretedVolume(speakerId: string) {
    return interpretationEnabled
      ? interpretationGain * speakerGain(speakerId)
      : 0;
  }

  // 마이크를 켜거나 장치를 바꾸면 트랙이 달라진다.
  function meterMicrophone() {
    if (!context) return;
    const track = room.localParticipant.getTrackPublication(
      Track.Source.Microphone,
    )?.audioTrack?.mediaStreamTrack;
    if (track === microphoneMeter?.track) return;
    microphoneMeter?.close();
    microphoneMeter = track && createSoundMeter(context, track, "microphone");
  }

  function closeAudio() {
    microphoneMeter?.close();
    microphoneMeter = undefined;
    // 직접 만들어 넘긴 것은 SDK가 닫지 않는다.
    void context?.close().catch(() => {});
    context = undefined;
    room.options.webAudioMix = true;
  }

  // 같은 방의 참여자도 데이터를 보낼 수 있다. 말한 때와 들은 때는 워커에게만 답한다.
  function requireWorker(identity: string) {
    if (!room.remoteParticipants.get(identity)?.isAgent)
      throw new Error("통역 워커의 요청이 아닙니다.");
  }

  /** 워커가 말한 통역음이 이 기기에서 언제 시작되고 끝났는지. `waitMs`까지 새 소리를 기다린다. */
  async function readPlayback(payload: string, waitMs: number) {
    const { track_sid } = JSON.parse(payload);
    const found = [...receptions].find(([track]) => track.sid === track_sid);
    const meter = found?.[1].meter;
    const output = context;
    if (!meter || !output) throw new Error("통역음을 잴 수 없습니다.");
    // 자동 재생이 막히면 음량도 재지 못하므로 기다리지 않는다.
    if (output.state === "running") await meter.nextStart(waitMs);
    return {
      state:
        output.state !== "running"
          ? "blocked"
          : interpretedVolume(found[1].speakerId) > 0
            ? "playing"
            : "muted",
      starts_ms: meter.starts(),
      ends_ms: meter.ends(),
      output_clock: !!outputTimestamp(output),
    };
  }

  // 워커는 살아 있어도 이 화자의 말을 내 언어로 통역하지 못할 수 있다. 강제 종료된 워커도 방에 남아 있으므로 지금 소리를 보내는 워커에게만 묻는다.
  // 바뀐 언어는 웹과 워커에 서로 다른 때에 도착하므로, 원음을 꺼도 되는지는 워커가 지금 쓰는 언어로 판단한다.
  function isInterpreted(speakerId: string) {
    return [...receptions.values()].some(({ live, worker, ...reception }) => {
      if (!live || reception.speakerId !== speakerId) return false;
      const read = (key: string) => worker.attributes[key]?.split(",");
      const speaking = read(`interpretation_langs:${speakerId}`)?.[0];
      const listening =
        read(`interpretation_langs:${me.participantId}`)?.[1] ?? listenLang;
      const failed = read(`interpretation_failed:${speakerId}`);
      return speaking !== listening && !failed?.includes(listening);
    });
  }

  function update() {
    meterMicrophone();
    let interpretation: CallState["interpretation"] = "off";
    const now = performance.now();
    const deadlines = preparingUntil;
    preparingUntil = new Map();
    const quiet = quietSince;
    quietSince = new Map();
    const previous = volumes;
    volumes = {};
    for (const participant of room.remoteParticipants.values()) {
      if (participant.isAgent) continue;
      const speakLang = speakLangs.get(participant.identity);
      // 언어를 모르는 사람은 통역되는지 알 수 없으므로 원음을 들려준다.
      const translate =
        interpretationEnabled &&
        speakLang !== undefined &&
        speakLang !== listenLang;
      const interpreted = translate && isInterpreted(participant.identity);
      if (translate) {
        // 나중에 들어왔거나 언어를 바꾼 사람의 통역도 처음에는 준비할 시간을 준다.
        const deadline =
          deadlines.get(participant.identity) ?? now + PREPARE_MS;
        preparingUntil.set(participant.identity, deadline);
        // 한 명이라도 통역되지 않으면 그 상태를 먼저 알린다.
        if (!interpreted && now >= deadline) interpretation = "failed";
        else if (!interpreted && interpretation !== "failed")
          interpretation = "preparing";
        else if (interpretation === "off") interpretation = "ok";
      }
      // 통화에 들어온 뒤로 말한 적이 없으면 이미 조용한 것으로 본다.
      const before = quiet.get(participant.identity) ?? -Infinity;
      const since = participant.isSpeaking ? Infinity : Math.min(before, now);
      quietSince.set(participant.identity, since);
      if (since === now) {
        // 1초마다 하는 점검만 기다리면 그사이 시작한 말에서 원음과 통역음이 겹친다.
        clearTimeout(quietTimer);
        quietTimer = setTimeout(update, QUIET_MS);
      }
      // 말하는 도중에 들어온 통역은 다음 말부터 적용되므로, 하던 말은 끝까지 원음으로 들려준다.
      const replaced =
        interpreted &&
        (previous[participant.identity] === 0 || now - since >= QUIET_MS);
      volumes[participant.identity] = replaced ? 0 : 1;
      const share = replaced ? (originalVolumes[speakLang] ?? 0) / 100 : 1;
      participant.setVolume(share * speakerGain(participant.identity));
    }
    // SDK는 퇴장한 사람을 발화자 목록에 잠시 남겨 둔다.
    const speaking = room.activeSpeakers
      .filter(
        (p) =>
          !p.isAgent && (p.isLocal || room.remoteParticipants.has(p.identity)),
      )
      .map((p) => p.identity);
    const overlay =
      typeof window !== "undefined" && window.pingpongOverlay
        ? {
            speakers: speakerLines(speaking, people),
            lines: captionLines(captions.read(Date.now()), people),
          }
        : undefined;
    onChange({
      overlay,
      connection: room.state,
      participantSid: room.localParticipant.sid,
      micOn: room.localParticipant.isMicrophoneEnabled,
      interpretation,
      soundBlocked: !room.canPlaybackAudio,
      speaking,
      volumes,
    });
  }

  // 워커가 강제 종료되면 서버가 이탈을 알리기까지 20초쯤 걸려, 패킷이 끊긴 것을 직접 확인한다.
  async function checkReception() {
    for (const [track, reception] of receptions) {
      const packets = await receivedPackets(track);
      const sinceGrowth = performance.now() - reception.grewAt;
      if (packets !== undefined && packets > reception.packets) {
        // 서버가 끊긴 트랙을 거두기 직전에 무음 패킷을 잠깐 보내므로, 두 번 잇달아 늘어야 받는 중으로 본다.
        reception.live ||= sinceGrowth < STALL_MS;
        // 한 번 들린 뒤에 끊기면 준비 중이 아니라 고장이다.
        if (reception.live) preparingUntil.set(reception.speakerId, 0);
        reception.grewAt = performance.now();
      } else if (sinceGrowth > STALL_MS) {
        reception.live = false;
      }
      // 통계가 잠깐 없으면 마지막 값을 두고, 0부터 다시 세면 그 값에서 다시 비교한다.
      reception.packets = packets ?? reception.packets;
    }
    update();
  }

  let unbind = () => {};
  let pending = Promise.resolve();
  room
    .on(RoomEvent.DataReceived, (data, sender, _kind, topic) => {
      if (typeof window === "undefined" || !window.pingpongOverlay) return;
      const frame = receiveSpeech(data, sender, topic);
      if (!frame || !speakLangs.has(frame.participantId)) return;
      captions.add(frame, Date.now());
      update();
    })
    .on(RoomEvent.Reconnecting, () => {
      captions.clear();
      update();
    })
    .on(RoomEvent.Connected, () => {
      unbind = bindAudio(room, () => {
        applyGains();
        update();
      });
      timer = setInterval(() => void checkReception(), CHECK_MS);
    })
    .on(RoomEvent.Disconnected, () => {
      unbind();
      clearInterval(timer);
      clearTimeout(quietTimer);
      closeAudio();
    })
    .on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      if (!isAudio(track) || receptions.has(track)) return;
      if (participant.isAgent) {
        // 이름이 `interpretation:{듣는 사람}:{말한 사람}`인 내 트랙만 받는다. 옛 워커의 트랙은 누구 말인지 몰라 원음으로 듣는다.
        const mine = `interpretation:${me.participantId}:`;
        const { trackName } = publication;
        if (!trackName.startsWith(mine)) return;
        receptions.set(track, {
          speakerId: trackName.slice(mine.length),
          worker: participant,
          packets: 0,
          grewAt: -Infinity,
          live: false,
          meter:
            context &&
            createSoundMeter(context, track.mediaStreamTrack, "speaker"),
        });
        applyGains();
      }
      // SDK가 다시 쓰는 오디오 요소에는 이전 음량 0이 남아 있을 수 있어 새로 만든다.
      track.attach(new Audio());
      update();
    })
    .on(RoomEvent.TrackUnsubscribed, (track) => {
      if (isAudio(track)) {
        receptions.get(track)?.meter?.close();
        receptions.delete(track);
      }
      track.detach();
      update();
    });
  for (const event of [
    RoomEvent.ConnectionStateChanged,
    RoomEvent.ParticipantConnected,
    RoomEvent.ParticipantDisconnected,
    RoomEvent.ActiveSpeakersChanged,
    RoomEvent.LocalTrackPublished,
    RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted,
    RoomEvent.ParticipantAttributesChanged,
    RoomEvent.AudioPlaybackStatusChanged,
  ] as const)
    room.on(event, update);

  // 워커는 받은 때와 답한 때로 두 기기의 시계 차이를 계산한다.
  room.registerRpcMethod(
    "playback.measure",
    async ({ callerIdentity, payload }) => {
      const received_ms = performance.now();
      requireWorker(callerIdentity);
      return JSON.stringify({
        ...(await readPlayback(payload, SILENT_MS)),
        hidden: document.hidden,
        client: clientName(),
        web_version: webVersion(),
        received_ms,
        answered_ms: performance.now(),
      });
    },
  );
  room.registerRpcMethod(
    "playback.end",
    async ({ callerIdentity, payload }) => {
      const received_ms = performance.now();
      requireWorker(callerIdentity);
      return JSON.stringify({
        ...(await readPlayback(payload, 0)),
        received_ms,
        answered_ms: performance.now(),
      });
    },
  );
  room.registerRpcMethod("speech.end", async ({ callerIdentity }) => {
    const received_ms = performance.now();
    requireWorker(callerIdentity);
    const delay = microphoneDelayMs();
    return JSON.stringify({
      ends_ms: microphoneMeter?.ends().map((at) => at - delay) ?? [],
      received_ms,
      answered_ms: performance.now(),
    });
  });

  return {
    async join(url: string, token: string) {
      // 재생과 같은 것을 써야 사용자가 고른 출력 장치의 지연까지 잴 수 있다.
      context = openAudioContext();
      if (context) room.options.webAudioMix = { audioContext: context };
      try {
        await room.connect(url, token);
      } catch (error) {
        closeAudio();
        throw error;
      }
    },
    collectVoice: (signal: AbortSignal, progress: (seconds: number) => void) =>
      captureSpeech(room, signal, progress),
    /** 나중에 들어온 사람의 언어를 모르면 원음과 통역음이 함께 들리므로, 참여자가 바뀌면 다시 넣는다. */
    setParticipants(participants: Speaker[]) {
      people = participants;
      speakLangs = byParticipant(participants);
      update();
    },
    /** 상대마다 원음과 통역음에 함께 곱하는 음량(%) */
    setParticipantVolumes(levels: Record<string, number>) {
      // 나간 사람의 음량이 지워져도 아직 남은 통역음이 갑자기 커지지 않게 한다.
      const left = Object.entries(personalVolumes).filter(
        ([id]) => !speakLangs.has(id),
      );
      personalVolumes = { ...Object.fromEntries(left), ...levels };
      applyGains();
      update();
    },
    /** 통역음과 함께 들을 원음의 비율(%). 말하는 언어별로 정한다. */
    setOriginalVolumes(levels: Record<string, number>) {
      originalVolumes = levels;
      update();
    },
    /** 새 언어의 통역음이 들리기 전까지는 원음을 들려준다. */
    setListenLang(lang: string) {
      if (lang === listenLang) return;
      listenLang = lang;
      update();
    },
    setInterpretationEnabled(enabled: boolean) {
      interpretationEnabled = enabled;
      applyGains();
      update();
    },
    setInterpretationVolume(percent: number) {
      interpretationGain = percent / 100;
      applyGains();
    },
    async setMicrophone(on: boolean) {
      const { sid } = room.localParticipant;
      try {
        pending = pending
          .catch(() => undefined)
          .then(() => microphone(room, on));
        await pending;
      } catch (error) {
        // 마이크를 여는 사이에 퇴장한 것은 오류가 아니다. 그새 다시 입장했으면(sid가 바뀜) 취소된 마이크를 새로 켠다.
        if (room.state === ConnectionState.Disconnected) return;
        if (!on || room.localParticipant.sid === sid) throw error;
        await this.setMicrophone(on);
      }
    },
    /** 자동 재생이 막혔을 때 버튼을 누른 순간에 불러야 한다. */
    startSound: () => room.startAudio(),
    /** 마이크와 받던 트랙, 점검 타이머까지 정리한다. */
    leave: () => room.disconnect(),
  };
}

function isAudio(track: RemoteTrack): track is RemoteAudioTrack {
  return isAudioTrack(track);
}

function byParticipant(participants: Speaker[]) {
  return new Map(participants.map((p) => [p.participantId, p.speakLang]));
}

async function receivedPackets(
  track: RemoteTrack,
): Promise<number | undefined> {
  const report = await track.getRTCStatsReport();
  for (const stat of report?.values() ?? [])
    if (stat.type === "inbound-rtp") return stat.packetsReceived;
}
