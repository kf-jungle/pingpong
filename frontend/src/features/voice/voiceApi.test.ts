import { afterEach, expect, it, vi } from "vitest";
import request from "../../../../contracts/voice/create.request.json";
import response from "../../../../contracts/voice/create.response.json";
import { uploadSample } from "./voiceApi";
import { encodeWav } from "./recording";

afterEach(() => vi.unstubAllGlobals());

const file = new Blob([new Uint8Array(request.size_bytes)], {
  type: request.content_type,
});
const ticket = { ...response, expires_at: "2099-01-01T00:00:00Z" };

it("세 문장 사이에 250ms 무음을 넣고 16kHz 모노 WAV 하나로 만든다", async () => {
  const blob = encodeWav([
    new Float32Array([1]),
    new Float32Array([-1]),
    new Float32Array([0.5]),
  ]);
  const view = new DataView(await blob.arrayBuffer());
  expect(view.getUint32(24, true)).toBe(16000);
  expect(view.getUint32(40, true)).toBe(8003 * 2);
  expect(view.getInt16(44, true)).toBe(32767);
  expect(view.getInt16(46, true)).toBe(0);
  expect(view.getInt16(44 + 4001 * 2, true)).toBe(-32767);
  expect(view.getInt16(44 + 8002 * 2, true)).toBe(16384);
});

it("메타데이터만 API에 보내고 PUT이 성공한 뒤에만 ID를 돌려준다", async () => {
  const transport = vi
    .fn()
    .mockResolvedValueOnce(Response.json(ticket, { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", transport);
  await expect(uploadSample(file, new AbortController().signal)).resolves.toBe(
    ticket.voice_sample_id,
  );
  expect(transport.mock.calls[0][0]).toBe("/api/v1/voice-samples");
  expect(JSON.parse(transport.mock.calls[0][1].body)).toEqual(request);
  expect(transport.mock.calls[1]).toEqual([
    ticket.upload_url,
    expect.objectContaining({
      method: "PUT",
      body: file,
      credentials: "omit",
      redirect: "error",
    }),
  ]);
});

it("PUT 실패 시 임시 자료를 삭제하고 오류를 전달한다", async () => {
  const transport = vi
    .fn()
    .mockResolvedValueOnce(Response.json(ticket))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", transport);
  await expect(
    uploadSample(file, new AbortController().signal),
  ).rejects.toMatchObject({ code: "UPLOAD_FAILED" });
  expect(transport.mock.calls[2]).toEqual([
    "/api/v1/voice-samples/vs_123",
    expect.objectContaining({ method: "DELETE" }),
  ]);
});

it("지정된 저장소 밖으로는 녹음을 보내지 않는다", async () => {
  const transport = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ ...ticket, upload_url: "https://unknown.example/voice" }),
    );
  vi.stubGlobal("fetch", transport);
  await expect(
    uploadSample(file, new AbortController().signal),
  ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  expect(transport).toHaveBeenCalledTimes(1);
});

it("발급된 ID와 업로드 경로가 다르면 녹음을 보내지 않는다", async () => {
  const transport = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ ...ticket, voice_sample_id: "vs_other" }),
    );
  vi.stubGlobal("fetch", transport);
  await expect(
    uploadSample(file, new AbortController().signal),
  ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  expect(transport).toHaveBeenCalledTimes(1);
});
