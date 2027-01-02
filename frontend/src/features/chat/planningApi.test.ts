import { afterEach, expect, test, vi } from "vitest";
import {
  saveSchedule,
  search,
  uploadFile,
  cancelSchedule,
} from "./planningApi";
import request from "../../../../contracts/examples/scheduled-message.request.json";
import reserved from "../../../../contracts/examples/scheduled-message.response.json";
import results from "../../../../contracts/examples/message-search.response.json";

afterEach(() => vi.unstubAllGlobals());

test("재시도는 예약 키를 재사용하고 수정은 예약 버전과 ID를 전달한다", async () => {
  const mock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(reserved))
    .mockResolvedValueOnce(Response.json({ ...reserved, revision: 2 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", mock);
  const args = [
    reserved.channel_id,
    request.text,
    request.send_at,
    request.file_ids,
    request.request_id,
  ] as const;
  const item = await saveSchedule(...args);
  expect(JSON.parse(String(mock.mock.calls[0][1]?.body))).toEqual(request);
  const edited = await saveSchedule(...args, item);
  expect(edited.revision).toBe(2);
  expect(mock.mock.calls[1][0]).toBe(
    "/api/v1/me/scheduled-messages/" + reserved.scheduled_id,
  );
  expect(mock.mock.calls[1][1]?.method).toBe("PATCH");
  expect(JSON.parse(String(mock.mock.calls[1][1]?.body)).revision).toBe(1);
  await cancelSchedule(edited);
  expect(mock.mock.calls[2][1]?.method).toBe("DELETE");
});
test("원문·번역문을 함께 읽고 허용된 대화 목록에 없는 검색 응답을 거부한다", async () => {
  const mock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(results))
    .mockResolvedValueOnce(Response.json({ ...results, channels: [] }));
  vi.stubGlobal("fetch", mock);
  const signal = new AbortController().signal;
  const filters = {
    server: "s_41",
    q: "작전",
    author: "u_test",
    channel: "c_41",
    from: "2027-01-02T15:00:00Z",
  };
  expect((await search(filters, signal)).items[0]).toMatchObject({
    id: "m_1",
    translation: "작전",
    text: "strategy",
  });
  expect(mock.mock.calls[0][0]).toBe(
    "/api/v1/messages/search?" + new URLSearchParams(filters),
  );
  await expect(search(filters, signal)).rejects.toMatchObject({
    code: "INVALID_RESPONSE",
  });
});
test("서명 주소에 세션을 보내지 않고 검사된 파일 ID만 받는다", async () => {
  const mock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        file_id: "f_1",
        upload_url: "https://storage.example.test/upload",
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 200 }))
    .mockResolvedValueOnce(Response.json({ file_id: "f_1", status: "ready" }));
  vi.stubGlobal("fetch", mock);
  const file = new File(["test"], "notes.txt", { type: "text/plain" });
  expect(await uploadFile(file, new AbortController().signal)).toBe("f_1");
  expect(mock.mock.calls[1][1]).toMatchObject({
    credentials: "omit",
    method: "PUT",
    redirect: "error",
    body: file,
  });
});
