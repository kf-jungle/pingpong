import { expect, test } from "@playwright/test";

test.use({
  launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
});

test("통화 마이크를 다시 열지 않고 음소거·통역 재생 뒤의 6초만 선별한다", async ({
  page,
}) => {
  await page.goto("/");
  const value = await page.evaluate(async () => {
    const path = "/src/features/voice/captureSpeech.ts";
    const { captureSpeech, remoteSpeech } = await import(path);
    const ctx = new AudioContext({ sampleRate: 48000 });
    const destination = ctx.createMediaStreamDestination();
    const track = destination.stream.getAudioTracks()[0];
    const mic = { isMuted: true, track: { mediaStreamTrack: track } };
    const local = { isMicrophoneEnabled: true, getTrackPublication: () => mic };
    let last = 0;
    const receiver = {
      getSynchronizationSources: () => [{ timestamp: last, audioLevel: 0.35 }],
    };
    const agent = {
      isSpeaking: false,
      audioTrackPublications: new Map([
        ["translated", { track: { receiver } }],
      ]),
    };
    const room = {
      state: "connected",
      localParticipant: local,
      activeSpeakers: [{ isLocal: true }],
      remoteParticipants: new Map([["agent", agent]]),
    };
    let opens = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      opens++;
      throw new Error("마이크 중복 요청");
    };
    const gain = ctx.createGain();
    gain.gain.value = 0.14;
    const envelope = ctx.createOscillator();
    const depth = ctx.createGain();
    depth.gain.value = 0.07;
    envelope.frequency.value = 3;
    envelope.connect(depth).connect(gain.gain);
    const voice = ctx.createOscillator();
    voice.frequency.value = 480;
    voice.connect(gain).connect(destination);
    envelope.start();
    voice.start();
    const stop = new AbortController();
    const samples: number[] = [];
    try {
      await ctx.resume();
      last = performance.now() - 1000;
      const stale = remoteSpeech(room);
      const result = captureSpeech(room, stop.signal, (s: number) =>
        samples.push(s),
      );
      const wait = (ms: number) =>
        new Promise((resolve) => setTimeout(resolve, ms));
      await wait(940);
      agent.isSpeaking = true;
      mic.isMuted = false;
      await wait(900);
      agent.isSpeaking = false;
      last = performance.now();
      const overlap = remoteSpeech(room);
      const early = samples.length;
      const blob: Blob = await result;
      const wav = new DataView(await blob.arrayBuffer());
      const cancel = new AbortController();
      const aborted = captureSpeech(room, cancel.signal, () => {});
      cancel.abort();
      const error = await aborted.catch((err: DOMException) => err.name);
      return {
        opens,
        early,
        overlap,
        stale,
        samples,
        size: blob.size,
        rate: wav.getUint32(24, true),
        channels: wav.getUint16(22, true),
        error,
        live: track.readyState,
      };
    } finally {
      stop.abort();
      track.stop();
      await ctx.close();
    }
  });
  expect(value).toMatchObject({
    opens: 0,
    early: 0,
    overlap: true,
    stale: false,
    size: 192044,
    rate: 16000,
    channels: 1,
    error: "AbortError",
    live: "live",
  });
  expect(value.samples).toHaveLength(15);
  expect(value.samples.at(-1)).toBe(6);
});
