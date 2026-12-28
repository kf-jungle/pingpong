// 로컬 LiveKit 시험 전용. 자격 정보는 표준 입력에서만 읽고 콘솔에 출력하지 않는다.
import { chromium } from "playwright";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const input = createInterface({ input: process.stdin });
const lines = input[Symbol.asyncIterator]();
const browser = await chromium.launch();

try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:7880/");
  await page.setContent("<button>Listen</button>");
  await page.addScriptTag({
    path: fileURLToPath(
      new URL(
        "../node_modules/livekit-client/dist/livekit-client.umd.js",
        import.meta.url,
      ),
    ),
  });
  await page.evaluate(() => {
    // WebRTC 패킷이 도착해도 기기가 음성을 렌더링하기 전에는 재생으로 집계하지 않는다.
    document.querySelector("button").onclick = () => {
      window.context = new AudioContext({ sampleRate: 48000 });
      window.context.resume();
    };
  });
  await page.click("button");
  await page.waitForFunction(() => window.context.state === "running", null, {
    timeout: 5000,
  });
  const config = JSON.parse((await lines.next()).value);
  await page.evaluate(async ({ token, listener, trackSid }) => {
    const context = window.context;
    if (context.state !== "running") throw new Error("재생 권한 없음");
    const worklet = new Blob(
      [
        `
      class Meter extends AudioWorkletProcessor {
        count = 0;
        sum = 0;
        process(inputs, outputs) {
          const samples = inputs[0]?.[0];
          if (!samples) return true;
          outputs[0][0].set(samples);
          for (let i = 0; i < samples.length; ++i) {
            this.sum += Math.abs(samples[i]);
            if (++this.count === sampleRate / 50) {
              this.port.postMessage([currentTime + (i+1)/sampleRate - 0.02, this.sum / this.count]);
              this.sum = this.count = 0;
            }
          }
          return true;
        }
      }
      registerProcessor("meter", Meter);
    `,
      ],
      { type: "text/javascript" },
    );
    const url = URL.createObjectURL(worklet);
    await context.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const room = new LivekitClient.Room();
    window.room = room;
    window.levels = [];
    const ready = new Promise((resolve, reject) => {
      room.on(
        LivekitClient.RoomEvent.TrackSubscribed,
        (track, pub, speaker) => {
          if (
            speaker.identity !== "worker" ||
            pub.trackSid !== trackSid ||
            pub.trackName !== "interpretation:" + listener ||
            track.kind !== "audio"
          ) {
            reject(new Error("다른 트랙이 구독됨"));
            return;
          }
          // Chromium에서 원격 트랙의 디코딩을 시작하고 출력은 Web Audio 한 곳으로 모은다.
          const element = track.attach();
          element.muted = true;
          element.play().catch(reject);
          const source = context.createMediaStreamSource(
            new MediaStream([track.mediaStreamTrack]),
          );
          const meter = new AudioWorkletNode(context, "meter", {
            outputChannelCount: [1],
          });
          meter.port.onmessage = ({ data }) => {
            if (window.levels.length < 7500) window.levels.push(data);
          };
          source.connect(meter).connect(context.destination);
          window.audio = { source, meter, track };
          resolve();
        },
      );
    });
    await room.connect("ws://127.0.0.1:7880", token);
    await ready;
  }, config);
  console.log("ready");
  if ((await lines.next()).value !== "finish") throw new Error("시험 중단");
  // 마지막 프레임의 지터 버퍼를 비운 후 장치 시계와 합성 결과를 대조한다.
  await page.waitForTimeout(600);
  const result = await page.evaluate(async () => {
    const { context, levels, audio, room } = window;
    const { contextTime, performanceTime } = context.getOutputTimestamp();
    const active =
      context.state === "running" &&
      audio.track.mediaStreamTrack.readyState === "live";
    audio.track.detach();
    audio.source.disconnect();
    audio.meter.disconnect();
    await room.disconnect();
    await context.close();
    return {
      levels,
      active,
      contextTime,
      outputTime: performance.timeOrigin + performanceTime,
    };
  });
  console.log(JSON.stringify(result));
} catch {
  console.error("청자 브라우저에서 시험을 마치지 못했습니다.");
  process.exitCode = 1;
} finally {
  input.close();
  await browser.close();
}
