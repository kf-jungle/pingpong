import processorUrl from "./soundMeterProcessor?worker&url";

// 워커의 요청이 소리보다 늦게 와도 지난 시각을 답할 수 있게 기억한다.
const MEMORY_MS = 5000;

type Report = { now: number; start?: number; end?: number };
export type SoundMeter = ReturnType<typeof createSoundMeter>;

const modules = new WeakMap<AudioContext, Promise<void>>();

/**
 * 트랙에서 소리가 시작되고 끝난 때를 `performance.now()` 시각으로 기억한다.
 *
 * 재생 경로와 나뉘어 있어 여기서 실패해도 소리는 그대로 난다.
 */
export function createSoundMeter(
  context: AudioContext,
  track: MediaStreamTrack,
  kind: "speaker" | "microphone",
) {
  let starts: number[] = [];
  let ends: number[] = [];
  let failed = false;
  let closed = false;
  let release = () => {};
  const waiting = new Set<{ until: number; resolve: () => void }>();

  function toPageTime(time: number) {
    const output = outputTimestamp(context);
    // 마이크 소리는 처리한 때가, 통역음은 출력 장치가 소리를 내는 때가 기준이다.
    return kind === "speaker" && output
      ? output.performanceTime + (time - output.contextTime) * 1000
      : performance.now() + (time - context.currentTime) * 1000;
  }

  function receive({ now, start, end }: Report) {
    const oldest = performance.now() - MEMORY_MS;
    if (start !== undefined)
      starts = [...starts.filter((at) => at > oldest), toPageTime(start)];
    if (end !== undefined)
      ends = [...ends.filter((at) => at > oldest), toPageTime(end)];
    for (const wait of waiting)
      if (start !== undefined || now >= wait.until) {
        waiting.delete(wait);
        wait.resolve();
      }
  }

  function stop() {
    for (const { resolve } of waiting) resolve();
    waiting.clear();
  }

  async function open() {
    let loading = modules.get(context);
    if (!loading) {
      loading = context.audioWorklet.addModule(processorUrl);
      modules.set(context, loading);
    }
    await loading;
    if (closed) return;
    const node = new AudioWorkletNode(context, "pingpong-sound-meter", {
      // 통역음은 보낸 소리가 깨끗해 작은 첫소리까지 잡는다. 마이크는 소음 차단이 말끝 뒤에도 잠시
      // 열려 있어, 방금 한 말보다 훨씬 작은 소리는 끝난 것으로 본다. 임시값이다.
      processorOptions: { relative: kind === "microphone" ? 0.1 : 0 },
      channelCount: 1,
      channelCountMode: "explicit",
      outputChannelCount: [1],
    });
    const source = context.createMediaStreamSource(new MediaStream([track]));
    node.port.onmessage = ({ data }) => receive(data);
    node.onprocessorerror = () => {
      failed = true;
      stop();
    };
    // 출력에 이어지지 않은 처리기는 멈추는 브라우저가 있다. 늘 무음을 내보내므로 들리지 않는다.
    source.connect(node).connect(context.destination);
    release = () => {
      node.port.postMessage(null);
      node.port.onmessage = null;
      node.onprocessorerror = null;
      node.disconnect();
      source.disconnect();
    };
  }
  const ready = open().catch(() => {
    modules.delete(context);
    failed = true;
    stop();
  });

  return {
    track,
    /** 최근 5초 안에 소리가 시작된 때 */
    starts: () => starts,
    /** 최근 5초 안에 소리가 끝난 때 */
    ends: () => ends,
    /** 소리가 새로 시작되거나 `ms`가 지날 때까지 기다린다. 잴 수 없으면 오류를 낸다. */
    async nextStart(ms: number) {
      await ready;
      if (!failed && !closed && ms > 0)
        await new Promise<void>((resolve) =>
          waiting.add({ until: context.currentTime + ms / 1000, resolve }),
        );
      if (failed || closed) throw new Error("소리를 잴 수 없습니다.");
    },
    close() {
      closed = true;
      release();
      stop();
    },
  };
}

/** SDK에 넘길 재생용 컨텍스트. SDK가 만들 때 해 주던, 화면을 누르면 막힌 소리를 켜는 일도 한다. */
export function openAudioContext() {
  let context: AudioContext;
  try {
    context = new AudioContext({ latencyHint: "interactive" });
  } catch {
    return;
  }
  function resume() {
    if (context.state === "suspended") void context.resume().catch(() => {});
  }
  document.body.addEventListener("click", resume);
  context.addEventListener("statechange", () => {
    if (context.state === "closed")
      document.body.removeEventListener("click", resume);
  });
  return context;
}

/** 출력 장치의 시각. 지원하지 않거나 지금과 1초 넘게 다르면 믿지 않는다. */
export function outputTimestamp(context: AudioContext) {
  const { contextTime, performanceTime } = context.getOutputTimestamp?.() ?? {};
  return contextTime &&
    performanceTime &&
    Math.abs(performanceTime - performance.now()) < 1000
    ? { contextTime, performanceTime }
    : undefined;
}

/** 운영체제와 브라우저 종류. 사람을 구분하는 데 쓰이지 않게 버전은 넣지 않는다. */
export function clientName(agent = navigator.userAgent) {
  const find = (names: [RegExp, string][]) =>
    names.find(([pattern]) => pattern.test(agent))?.[1] ?? "other";
  const system = find([
    [/Windows/, "windows"],
    [/Android/, "android"],
    [/iPhone|iPad/, "ios"],
    [/Mac OS/, "mac"],
    [/Linux/, "linux"],
  ]);
  const browser = find([
    [/Electron\//, "desktop"],
    [/Edg/, "edge"],
    [/Firefox\/|FxiOS/, "firefox"],
    [/Chrome\/|CriOS/, "chrome"],
    [/Safari\//, "safari"],
  ]);
  return `${system}-${browser}`;
}

/** 배포할 때마다 달라지는 시작 스크립트의 파일 이름. 개발 서버에서는 `main.tsx`다. */
export function webVersion() {
  const script = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src*="/assets/"], script[src*="/src/main"]',
  );
  return script?.src.split("?")[0].split("/").pop() ?? null;
}
