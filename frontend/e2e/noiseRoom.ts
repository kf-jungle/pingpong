// 브라우저에서 실제 SDK의 로컬 캡처와 트랙 교체를 사용하고 서버 발행만 대체한다.
import {
  Room,
  type LocalTrackPublication,
  type LocalAudioTrack,
} from "livekit-client";
import {
  bindAudio,
  selectDevice,
  setDeviceSuppression,
  microphone,
  useAudio,
} from "../src/features/call/audioSettings";

export async function checkMicrophone() {
  const room = new Room({ webAudioMix: true });
  const ctx = new AudioContext();
  await room.localParticipant.setAudioContext(ctx);
  const unbind = bindAudio(room, () => {});
  const published: LocalAudioTrack[] = [];
  Object.assign(room.localParticipant, {
    publishTrack: async (track: LocalAudioTrack) => {
      published.push(track);
    },
  });
  try {
    await microphone(room, true);
    const [track] = published;
    const first = track.mediaStreamTrack;
    const attached = track.getProcessor()?.processedTrack === first;
    const analyser = ctx.createAnalyser();
    const source = ctx.createMediaStreamSource(new MediaStream([first]));
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    async function hasSignal() {
      let peak = 0;
      for (let i = 0; i < 30; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        analyser.getFloatTimeDomainData(samples);
        for (const v of samples) peak = Math.max(peak, Math.abs(v));
      }
      return peak > 0.00001;
    }
    const before = await hasSignal();
    useAudio.setState({ monitoring: true });
    await new Promise((resolve) => setTimeout(resolve, 250));
    const during = await hasSignal();
    useAudio.setState({ monitoring: false });
    const after = await hasSignal();
    source.disconnect();
    await track.mute();
    await track.unmute();
    await track.restartTrack();
    const second = track.mediaStreamTrack;
    const restarted =
      track.getProcessor()?.processedTrack === second &&
      second !== first &&
      second.readyState === "live";
    track.stop();
    return {
      before,
      during,
      after,
      count: published.length,
      attached,
      restarted,
      oldState: first.readyState,
      newState: second.readyState,
    };
  } finally {
    useAudio.setState({ monitoring: false });
    for (const track of published) if (!track.isStopped) track.stop();
    unbind();
    await ctx.close();
    await room.disconnect();
  }
}

// 서버 발행만 대체하고 장치 전환, 트랙 재시작과 음소거는 실제 SDK에서 실행한다.
export async function checkDeviceRecovery() {
  const room = new Room({ webAudioMix: true });
  const ctx = new AudioContext();
  const local = room.localParticipant;
  await local.setAudioContext(ctx);
  const unbind = bindAudio(room, () => {});
  let active: LocalAudioTrack | undefined;
  Object.assign(local, {
    publishTrack: async (track: LocalAudioTrack) => {
      active = track;
      const publication = {
        source: track.source,
        audioTrack: track,
        track,
        get isMuted() {
          return track.isMuted;
        },
        mute: () => track.mute(),
        unmute: () => track.unmute(),
      } as unknown as LocalTrackPublication;
      local.audioTrackPublications.set("mic", publication);
      local.trackPublications.set("mic", publication);
    },
  });
  const devices = navigator.mediaDevices;
  const capture = devices.getUserMedia.bind(devices);
  try {
    await microphone(room, true);
    if (!active) throw Error("가상 입력을 열지 못했습니다.");
    const track: LocalAudioTrack = active;
    async function signalPresent() {
      const analyser = ctx.createAnalyser();
      const src = ctx.createMediaStreamSource(
        new MediaStream([track.mediaStreamTrack]),
      );
      src.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let signal = false;
      for (let i = 0; i < 60 && !signal; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        analyser.getFloatTimeDomainData(samples);
        signal = samples.some((v) => Math.abs(v) > 0.00001);
      }
      src.disconnect();
      return signal;
    }
    const applied = [];
    for (const enabled of [false, true]) {
      await setDeviceSuppression(enabled);
      applied.push(track.getSourceTrackSettings().noiseSuppression);
    }
    const restored = [];
    for (const failure of [
      "NotFoundError",
      "NotReadableError",
      "NotAllowedError",
    ]) {
      let attempts = 0;
      devices.getUserMedia = async (options) => {
        if (++attempts === 1) throw new DOMException("unavailable", failure);
        return capture(options);
      };
      await selectDevice("input", "unavailable");
      const signal = await signalPresent();
      restored.push({ attempts, signal, enabled: local.isMicrophoneEnabled });
    }
    devices.getUserMedia = async () => {
      throw new DOMException("denied", "NotAllowedError");
    };
    await selectDevice("input", "gone");
    const enabled = local.isMicrophoneEnabled;
    const notice = useAudio.getState().notice;
    devices.getUserMedia = capture;
    await selectDevice("input", "");
    await microphone(room, true);
    const resumed = local.isMicrophoneEnabled && (await signalPresent());
    return { applied, restored, enabled, notice, resumed };
  } finally {
    devices.getUserMedia = capture;
    local.trackPublications.clear();
    local.audioTrackPublications.clear();
    active?.stop();
    unbind();
    await room.disconnect();
    await ctx.close();
  }
}
