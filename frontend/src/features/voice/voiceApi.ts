import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";

// PP-11의 운영 프록시와 PP-13의 입장 세션을 함께 사용한다. S3 PUT은 서명 주소로 직접 보낸다.
export function voiceFetch(path: string, init: RequestInit) {
  const origin =
    globalThis.location?.origin === "https://ping-pong.tech"
      ? "https://api.ping-pong.tech"
      : "";
  return fetch(origin + path, {
    ...init,
    credentials: path.startsWith("/api/v1/rooms/") ? "omit" : "include",
    redirect: "error",
  });
}

const request = createApi(voiceFetch);
const ticket = z
  .object({
    voice_sample_id: z.string().regex(/^vs_[\w-]+$/),
    upload_url: z.url(),
    expires_at: z.iso.datetime(),
  })
  .refine(({ upload_url, voice_sample_id }) => {
    const url = URL.parse(upload_url);
    if (!url || url.username || url.password || url.hash) return false;
    const path = "/voice-staging/" + voice_sample_id;
    if (
      import.meta.env.DEV &&
      url.protocol === "http:" &&
      url.hostname === "127.0.0.1"
    ) {
      // 로컬 S3는 버킷 이름도 경로에 포함한다.
      return (
        url.pathname === path ||
        url.pathname === "/" + url.pathname.split("/")[1] + path
      );
    }
    return (
      url.protocol === "https:" &&
      !url.port &&
      url.hostname.endsWith(".s3.ap-northeast-2.amazonaws.com") &&
      url.pathname === path
    );
  })
  .transform((data) => ({
    id: data.voice_sample_id,
    url: data.upload_url,
    expiresAt: data.expires_at,
  }));

export type DeleteOutcome = "deleted" | "not_found";

export async function deleteSample(id: string): Promise<DeleteOutcome> {
  try {
    await request("R037", z.undefined(), { params: { voice_sample_id: id } });
    return "deleted";
  } catch (e) {
    if (e instanceof ApiError && e.status === 404 && e.code === "NOT_FOUND")
      return "not_found";
    throw e;
  }
}

export async function uploadSample(
  file: Blob,
  signal: AbortSignal,
  onExpiry?: (expiresAt: number) => void,
) {
  const target = await request("R036", ticket, {
    body: {
      file_name: "voice.wav",
      content_type: file.type,
      size_bytes: file.size,
    },
    signal,
  });
  try {
    if (Date.parse(target.expiresAt) <= Date.now()) throw new Error("EXPIRED");
    const response = await fetch(target.url, {
      method: "PUT",
      body: file,
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": file.type, "If-None-Match": "*" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    });
    if (!response.ok) throw new ApiError("UPLOAD_FAILED", response.status);
    signal.throwIfAborted();
    // 서명 유효시간 5분, 방 연결에 따른 보관 연장 여부는 발급 한 시간 뒤 확인한다.
    onExpiry?.(
      Math.min(Date.now() + 3600000, Date.parse(target.expiresAt) + 55 * 60000),
    );
    return target.id;
  } catch (error) {
    // 연결이 끊겨 삭제 요청도 실패하면 서버가 임시 파일을 만료 처리한다.
    await deleteSample(target.id).catch(() => undefined);
    throw error;
  }
}

// 미리 듣기는 JSON 대신 한 문장의 WAV를 받는다. 등록 주소에는 음성을 보내지 않는다.
export async function previewSample(id: string, signal: AbortSignal) {
  if (!/^vs_[\w-]+$/.test(id)) throw new ApiError("VOICE_SAMPLE_INVALID", 0);
  const response = await voiceFetch(`/api/v1/voice-samples/${id}/preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ consent: true }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
    cache: "no-store",
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(
      typeof data?.code === "string" ? data.code : "PREVIEW_FAILED",
      response.status,
    );
  }
  const audio = await response.blob();
  if (audio.type !== "audio/wav" || audio.size <= 44 || audio.size > 1440044)
    throw new ApiError("INVALID_RESPONSE", response.status);
  const view = new DataView(await audio.slice(0, 44).arrayBuffer());
  if (
    view.getUint32(0) !== 0x52494646 ||
    view.getUint32(4, true) !== audio.size - 8 ||
    view.getUint32(8) !== 0x57415645 ||
    view.getUint32(12) !== 0x666d7420 ||
    view.getUint32(16, true) !== 16 ||
    view.getUint32(36) !== 0x64617461 ||
    audio.size % 2 !== 0 ||
    view.getUint16(20, true) !== 1 ||
    view.getUint16(22, true) !== 1 ||
    view.getUint32(24, true) !== 24000 ||
    view.getUint16(34, true) !== 16 ||
    view.getUint32(40, true) !== audio.size - 44
  )
    throw new ApiError("INVALID_RESPONSE", response.status);
  return audio;
}

export async function recognizeSample(
  id: string,
  clips: Float32Array[],
  signal: AbortSignal,
) {
  if (!/^vs_[\w-]+$/.test(id)) throw new ApiError("VOICE_SAMPLE_INVALID", 0);
  const response = await voiceFetch(`/api/v1/voice-samples/${id}/recognize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      consent: true,
      clip_samples: clips.map((c) => c.length),
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new ApiError(
      typeof data?.code === "string" ? data.code : "RECOGNITION_FAILED",
      response.status,
    );
  return z.object({ texts: z.array(z.string().max(512)).length(3) }).parse(data)
    .texts;
}
