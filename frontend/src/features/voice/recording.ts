const rate = 16000;
const frame = rate / 50;
const minSamples = rate * 2;

export async function decodeClip(blob: Blob) {
  const context = new OfflineAudioContext(1, 1, rate);
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  return trimRecording(audio.getChannelData(0));
}

function pcm16(sample: number) {
  return Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
}

// 서버 VoiceAudio와 동일하게 PCM16의 20ms 구간 중 25개 이상이 -38dBFS를 넘어야 한다.
export function trimRecording(samples: Float32Array) {
  if (samples.length < minSamples) throw new Error("TOO_SHORT");
  let first = -1;
  let end = 0;
  let audible = 0;
  for (let pos = 0; pos + frame <= samples.length; pos += frame) {
    let energy = 0;
    for (let i = pos; i < pos + frame; i++) energy += pcm16(samples[i]) ** 2;
    if (energy < 413 ** 2 * frame) continue;
    if (first < 0) first = pos;
    end = pos + frame;
    audible++;
  }
  if (audible < 25) throw new Error("NO_INPUT");

  // 말 사이의 쉼은 그대로 두고 양 끝만 300ms 여유를 둔다. 원본에서 최소 2초를 유지한다.
  const margin = 15 * frame;
  const lastStart = Math.floor((samples.length - minSamples) / frame) * frame;
  const start = Math.min(Math.max(0, first - margin), lastStart);
  return samples.slice(start, Math.max(start + minSamples, end + margin));
}

export function encodeWav(clip: Float32Array) {
  const length = clip.length;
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
  for (const sample of clip) {
    view.setInt16(offset, pcm16(sample), true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}
