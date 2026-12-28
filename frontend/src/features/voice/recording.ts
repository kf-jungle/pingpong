const rate = 16000;

// 각 녹음을 같은 표본율의 모노 PCM으로 변환한다. 컨테이너 파일을 그대로 이어 붙이면 뒷부분이 유실된다.
export async function decodeClip(blob: Blob) {
  const context = new OfflineAudioContext(1, 1, rate);
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  const samples = audio.getChannelData(0);
  if (samples.length < rate / 2 || !samples.some((s) => Math.abs(s) > 0.01))
    throw new Error("NO_INPUT");
  return samples;
}

export function encodeWav(clips: Float32Array[]) {
  const gap = rate / 4;
  const length =
    clips.reduce((n, clip) => n + clip.length, 0) + gap * (clips.length - 1);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  function tag(offset: number, value: string) {
    new Uint8Array(buffer, offset, 4).set(new TextEncoder().encode(value));
  }
  tag(0, "RIFF");
  view.setUint32(4, buffer.byteLength - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, length * 2, true);
  let offset = 44;
  for (const clip of clips) {
    for (const sample of clip) {
      view.setInt16(
        offset,
        Math.round(Math.max(-1, Math.min(1, sample)) * 32767),
        true,
      );
      offset += 2;
    }
    offset += gap * 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}
