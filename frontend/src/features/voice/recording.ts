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

// 서버의 VoiceAudio와 같은 20ms 프레임과 -38dBFS 기준으로 말소리가 있는지 확인한다.
// 인식 API는 문장별 표본 수를 받으므로 녹음의 앞뒤 침묵은 경계로 세지 않는다.
export function splitRecording(samples: Float32Array) {
  const frame = rate / 50;
  const levels: number[] = [];
  for (let pos = 0; pos + frame <= samples.length; pos += frame) {
    let energy = 0;
    for (let i = pos; i < pos + frame; i++) energy += samples[i] ** 2;
    levels.push(Math.sqrt(energy / frame));
  }
  const sorted = [...levels].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length / 10)] ?? 0;
  const threshold = Math.max(413 / 32767, Math.min(0.035, floor * 2));
  const pauses: { at: number; length: number }[] = [];
  let last = -1;
  for (const [i, level] of levels.entries()) {
    if (level < threshold) continue;
    const length = i - last - 1;
    if (last >= 0 && length >= 16)
      pauses.push({ at: Math.floor((last + 1 + i) / 2), length });
    last = i;
  }
  if (last < 0) throw new Error("NO_INPUT");
  // 긴 두 쉼의 중앙을 사용한다. 경계가 모호하면 단어 중간을 임의로 자르지 않는다.
  const cuts = pauses
    .sort((a, b) => b.length - a.length)
    .slice(0, 2)
    .map((p) => p.at)
    .sort((a, b) => a - b);
  if (cuts.length !== 2) throw new Error("NO_PAUSES");
  // 자동 종료까지 기다린 무음은 제외하되 첫소리와 끝소리 양쪽에 300ms 여유를 둔다.
  const first = levels.findIndex((level) => level >= threshold);
  const offsets = [
    Math.max(0, (first - 15) * frame),
    ...cuts.map((i) => i * frame),
    Math.min(samples.length, (last + 1 + 15) * frame),
  ];
  return offsets.slice(1).map((end, i) => {
    const start = offsets[i];
    const sound = levels
      .slice(start / frame, Math.floor(end / frame))
      .filter((level) => level >= threshold);
    if (end - start < rate / 2 || end - start > rate * 13 || sound.length < 10)
      throw new Error("NO_PAUSES");
    return samples.slice(start, end);
  });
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
