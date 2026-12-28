import detailFixture from "../../../../contracts/room/detail.response.json";
import { afterEach, expect, test, vi } from "vitest";
import createRequest from "../../../../contracts/room/create.request.json";
import joinRequest from "../../../../contracts/room/invite-join.request.json";
import { enterRoom, issueCode, previewInvite, roomDetails } from "./roomApi";

const response = {
  room_id: "r_1",
  participant_id: "p_1",
  room_token: "<room_token>",
  livekit_token: "<livekit_token>",
};
const sessionPath = "/api/v1/guest-sessions";
function sessionReady() {
  return new Response(null, { status: 204 });
}
const inviteUrl = "https://example.test/i/test-link";
const session = {
  roomId: "r_1",
  participantId: "p_1",
  roomToken: response.room_token,
  livekitToken: response.livekit_token,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([
  { request: createRequest, path: "/api/v1/rooms", code: undefined },
  { request: joinRequest, path: "/api/v1/invites/012345/join", code: "012345" },
])(
  "방 생성과 입장 시 $path 요청에 실제 안내 버전과 약관 동의, 선택 동의 거절까지 전송한다",
  async ({ request, path, code }) => {
    const fetch = vi.fn(async (url: string, init: RequestInit) =>
      url === sessionPath && init.method === "POST"
        ? sessionReady()
        : Response.json({ ...response, invite_url: inviteUrl }),
    );
    vi.stubGlobal("fetch", fetch);
    const form = new FormData();
    if ("name" in request) {
      form.set("room", "듀오 연습");
      form.set("game", "pubg");
      form.set("visibility", "private");
      form.set("capacity", "2");
    }
    form.set("nickname", code ? "손님" : "방장");
    form.set("speak_lang", code ? "en" : "ko");
    form.set("listen_lang", code ? "en" : "ko");
    await expect(enterRoom(form, code)).rejects.toMatchObject({
      code: "CONSENT_REQUIRED",
    });
    expect(fetch).not.toHaveBeenCalled();
    for (const only of ["ai_processing", "terms_accepted"]) {
      form.set(only, "on");
      await expect(enterRoom(form, code)).rejects.toMatchObject({
        code: "CONSENT_REQUIRED",
      });
      expect(fetch).not.toHaveBeenCalled();
      form.delete(only);
    }
    form.set("terms_accepted", "on");
    form.set("ai_processing", "on");
    await expect(enterRoom(form, code)).resolves.toEqual(session);
    expect(fetch).toHaveBeenCalledWith(
      path,
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(
      code ? [path] : [sessionPath, path],
    );
    expect(JSON.parse(String(fetch.mock.calls.at(-1)?.[1].body))).toEqual({
      ...request,
      request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  },
);
test("배포 환경에서도 초대 조회는 세션 쿠키를 포함한다", async () => {
  vi.stubGlobal("location", { origin: "https://ping-pong.tech" });
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      name: "듀오",
      game: "pubg",
      map: null,
      capacity: 2,
      participants: 1,
      langs: ["ko"],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  await previewInvite("012345");
  expect(fetch).toHaveBeenCalledWith(
    "https://api.ping-pong.tech/api/v1/invites/012345",
    expect.objectContaining({ method: "GET", credentials: "include" }),
  );
});

test("인증된 방장만 초대 경로를 받고 코드 앞자리 0이 유지된다", async () => {
  vi.stubGlobal("location", { origin: "https://ping-pong.tech" });
  const detail = {
    ...detailFixture,
    room: {
      ...detailFixture.room,
      name: "듀오",
      game: "pubg",
      map: null,
      capacity: 2,
      visibility: "private",
      host_participant_id: "p_1",
    },
    my_participant_id: "p_1",
    invite: { invite_url: inviteUrl, room_code: null },
    participants: [
      { number: 1, participant_id: "p_1", nickname: "방장", speak_lang: "ko" },
    ],
    my_settings: {
      ...detailFixture.my_settings,
      speak_lang: "ko",
      listen_lang: "ko",
    },
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(detail))
    .mockResolvedValueOnce(Response.json({ room_code: "012345" }))
    .mockResolvedValueOnce(
      Response.json({
        ...detail,
        room: { ...detail.room, host_participant_id: "p_2" },
      }),
    )
    .mockResolvedValueOnce(Response.json({ room_code: 12345 }));
  vi.stubGlobal("fetch", fetch);
  const signal = new AbortController().signal;
  await expect(roomDetails(session, signal)).resolves.toMatchObject({
    invite: { inviteUrl, roomCode: null },
  });
  await expect(issueCode(session)).resolves.toBe("012345");
  await expect(roomDetails(session, signal)).resolves.toMatchObject({
    invite: null,
  });
  await expect(issueCode(session)).rejects.toMatchObject({
    code: "INVALID_RESPONSE",
  });
  const url = "https://api.ping-pong.tech/api/v1/rooms/r_1";
  expect(fetch.mock.calls.map(([path, init]) => [path, init.method])).toEqual([
    [url, "GET"],
    [url + "/invite-code", "POST"],
    [url, "GET"],
    [url + "/invite-code", "POST"],
  ]);
  for (const [, init] of fetch.mock.calls) {
    expect(init.credentials).toBe("omit");
    expect(init.headers).toEqual({
      Authorization: "Bearer " + response.room_token,
    });
  }
});

function createRoomForm() {
  const form = new FormData();
  form.set("room", "테스트");
  form.set("game", "valorant");
  form.set("capacity", "2");
  form.set("visibility", "private");
  form.set("nickname", "방장");
  form.set("speak_lang", "ko");
  form.set("listen_lang", "ko");
  form.set("terms_accepted", "on");
  form.set("ai_processing", "on");
  return form;
}

test("요청 처리 중이거나 응답이 유실되면 같은 입력에만 요청 ID를 재사용한다", async () => {
  const create = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ code: "TOO_MANY_REQUESTS" }, { status: 429 }),
    )
    .mockRejectedValueOnce(new TypeError("network"))
    .mockImplementation(async () =>
      Response.json({ ...response, invite_url: inviteUrl }),
    );
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url === sessionPath ? sessionReady() : create(url, init),
  );
  const form = createRoomForm();
  await expect(enterRoom(form)).rejects.toMatchObject({ status: 429 });
  await expect(enterRoom(form)).rejects.toThrow("network");
  form.set("nickname", "새 방장");
  await enterRoom(form);
  await enterRoom(form);
  const ids = create.mock.calls.map(
    ([, init]) => JSON.parse(init.body).request_id,
  );
  expect(ids[0]).toBe(ids[1]);
  expect(ids[2]).not.toBe(ids[1]);
  expect(ids[3]).not.toBe(ids[2]);
});

test.each([200, 503])(
  "세션 발급이 204가 아니면 방 생성 요청을 보내지 않는다 (%i)",
  async (status) => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal("fetch", fetch);
    const form = createRoomForm();
    await expect(enterRoom(form)).rejects.toMatchObject({
      code: "SESSION_UNAVAILABLE",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      sessionPath,
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
  },
);

test("배포 주소에서 세션 발급을 거쳐 방 생성 응답 유실 후에도 기존 요청 ID를 전송한다", async () => {
  vi.stubGlobal("location", { origin: "https://ping-pong.tech" });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(sessionReady())
    .mockRejectedValueOnce(new TypeError("network"))
    .mockRejectedValueOnce(new TypeError("session"))
    .mockResolvedValueOnce(sessionReady())
    .mockResolvedValueOnce(
      Response.json({ ...response, invite_url: inviteUrl }),
    );
  vi.stubGlobal("fetch", fetch);
  const form = createRoomForm();
  form.set("room", " " + "가".repeat(26) + " ");
  form.set("nickname", "😀".repeat(10));
  await expect(enterRoom(form)).rejects.toThrow("network");
  await expect(enterRoom(form)).rejects.toMatchObject({
    code: "SESSION_UNAVAILABLE",
  });
  await expect(enterRoom(form)).resolves.toEqual(session);
  const api = "https://api.ping-pong.tech";
  const rooms = api + "/api/v1/rooms";
  const guest = api + sessionPath;
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    guest,
    rooms,
    guest,
    guest,
    rooms,
  ]);
  for (const [, init] of fetch.mock.calls) {
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
  }
  const first = JSON.parse(fetch.mock.calls[1][1].body);
  expect(first.request_id).toBeTruthy();
  expect(JSON.parse(fetch.mock.calls[4][1].body)).toEqual(first);
});

test.each([
  ["room", "가".repeat(27), undefined],
  ["nickname", "가".repeat(21), undefined],
  ["nickname", "😀".repeat(10) + "가", "012345"],
  ["nickname", "손\0님", "test-link"],
] as const)(
  "유효하지 않은 %s은 세션 발급과 입장 전에 차단한다 (%s, %s)",
  async (key, value, code) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const form = createRoomForm();
    form.set(key, value);
    await expect(enterRoom(form, code)).rejects.toMatchObject({
      code: "INVALID_REQUEST",
    });
    expect(fetch).not.toHaveBeenCalled();
  },
);

test.each([
  "/i/test-link",
  "ftp://example.test/i/test-link",
  "https://user@example.test/i/test-link",
  "https://example.test/i/test-link?redirect=other",
  "https://example.test/i/test-link#fragment",
  "https://example.test/other/../i/test-link",
  "https://example.test\\other/i/test-link",
  "https://example.test/i/",
  "http://localhost:99999/i/test-link",
  "http://localhost:0/i/test-link",
  "https://example.test:000/i/test-link",
  "https://example.test:/i/test-link",
])("잘못된 초대 URL 응답을 거절한다 (%s)", async (url) => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(sessionReady())
    .mockResolvedValueOnce(Response.json({ ...response, invite_url: url }));
  vi.stubGlobal("fetch", fetch);
  await expect(enterRoom(createRoomForm())).rejects.toMatchObject({
    code: "INVALID_RESPONSE",
  });
});
