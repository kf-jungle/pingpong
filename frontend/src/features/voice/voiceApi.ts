import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";

const request = createApi((path, init) => fetch(path, init));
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

export function deleteSample(id: string) {
  return request("R037", z.undefined(), { params: { voice_sample_id: id } });
}

export async function uploadSample(file: Blob, signal: AbortSignal) {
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
    return target.id;
  } catch (error) {
    // 연결이 끊겨 삭제 요청도 실패하면 서버가 임시 파일을 만료 처리한다.
    await deleteSample(target.id).catch(() => undefined);
    throw error;
  }
}
