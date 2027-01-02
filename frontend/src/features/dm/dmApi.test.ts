import { afterEach, expect, test, vi } from "vitest";
import created from "../../../../contracts/dm/create.response.json";
import createRequest from "../../../../contracts/dm/create.request.json";
import group from "../../../../contracts/dm/group.response.json";
import groupRequest from "../../../../contracts/dm/group.create.request.json";
import list from "../../../../contracts/dm/list.response.json";
import renameRequest from "../../../../contracts/dm/rename.request.json";
import addRequest from "../../../../contracts/dm/add-members.request.json";
import updated from "../../../../contracts/websocket/dm.updated.json";
import { ApiError } from "../../shared/api/client";
import {
  addDmMembers,
  dmError,
  dmPreview,
  dmTitle,
  getDm,
  leaveDm,
  listDms,
  openDm,
  renameDm,
  updatedDm,
  type Dm,
} from "./dmApi";

afterEach(() => vi.unstubAllGlobals());

const signal = new AbortController().signal;
const denied = (code: string, status: number) =>
  Response.json({ code }, { status });
function stub(...responses: (Response | Error)[]) {
  const fetch = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
  for (const response of responses)
    if (response instanceof Error) fetch.mockRejectedValueOnce(response);
    else fetch.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", fetch);
  return () =>
    fetch.mock.calls.map(([path, init]) => [
      init.method + " " + path.replace("/api/v1", ""),
      init.body ? (JSON.parse(init.body as string) as unknown) : undefined,
    ]);
}

test("계약의 1:1·그룹·목록 응답을 읽고 요청은 계약과 같은 본문으로 보낸다", async () => {
  const calls = stub(
    Response.json(created, { status: 201 }),
    Response.json(group, { status: 201 }),
    Response.json(list),
    Response.json({ ...group, name: renameRequest.name }),
    Response.json(group),
  );
  const direct = await openDm(createRequest.user_ids);
  expect(direct).toMatchObject({ type: "direct", lastMessage: null });
  expect(dmTitle(direct, "u_1")).toBe("Emma #1183");
  const squad = await openDm(groupRequest.user_ids, groupRequest.name);
  expect(dmTitle(squad, "u_1")).toBe("주말 스쿼드");
  expect(dmTitle(squad, "u_1", "en")).toBe("주말 스쿼드");
  expect(dmPreview(direct, "en")).toBe("No messages yet.");
  const page = await listDms(null, signal);
  expect(page.nextBefore).toBeNull();
  expect(dmPreview(page.items[0])).toBe("다음 판 갈까요?");
  expect(
    dmPreview({
      ...page.items[0],
      lastMessage: { ...page.items[0].lastMessage!, text: "||결과||" },
    }),
  ).toBe("스포일러");
  expect(dmPreview(page.items[0], "ja")).toBe("다음 판 갈까요?");
  expect((await renameDm("c_9", renameRequest.name)).name).toBe("평일 스쿼드");
  await addDmMembers("c_9", addRequest.user_ids);
  expect(calls()).toEqual([
    ["POST /dms", createRequest],
    ["POST /dms", groupRequest],
    ["GET /dms", undefined],
    ["PATCH /dms/c_9", renameRequest],
    ["POST /dms/c_9/members", addRequest],
  ]);
  expect(updatedDm(updated)).toBe("c_9");
  expect(updatedDm({ type: "dm.updated", data: {} })).toBeUndefined();
});

test("이름을 지울 때는 null을 보낸다", async () => {
  const calls = stub(Response.json({ ...group, name: null }));
  await renameDm("c_9", null);
  expect(calls()).toEqual([["PATCH /dms/c_9", { name: null }]]);
});

test("다른 대화의 응답과 경로가 되는 번호는 받지 않는다", async () => {
  stub(
    Response.json(group),
    Response.json({
      items: [{ ...group, channel_id: ".." }],
      next_before: null,
    }),
    Response.json({
      ...list,
      items: [{ ...list.items[0], channel_id: "c_other" }],
    }),
  );
  await expect(getDm("c_10", signal)).rejects.toThrow("INVALID_RESPONSE");
  await expect(listDms(null, signal)).rejects.toThrow("INVALID_RESPONSE");
  await expect(listDms(null, signal)).rejects.toThrow("INVALID_RESPONSE");
});

test("그룹 제목은 이름, 참여자, 혼자 남은 상태를 구분한다", () => {
  const person = (userId: string, nickname: string) => ({
    userId,
    nickname,
    tag: "0001",
    status: undefined,
  });
  const room = (...names: string[]): Dm => ({
    channelId: "g",
    type: "group",
    name: null,
    members: [
      person("me", "나"),
      ...names.map((name, i) => person("u" + i, name)),
    ],
    lastMessage: null,
  });
  expect(dmTitle(room("서아", "민재", "지우", "도윤"), "me")).toBe(
    "서아, 민재 외 2명",
  );
  expect(dmTitle(room("서아", "민재"), "me")).toBe("서아, 민재");
  expect(dmTitle(room(), "me")).toBe("나만 남은 대화");
});

test("이름 변경과 추가의 응답이 끊기면 대화를 다시 읽어 반영됐는지 확인한다", async () => {
  const lost = () => new TypeError("연결 끊김");
  const calls = stub(
    lost(),
    Response.json({ ...group, name: "평일 스쿼드" }),
    lost(),
    Response.json(group),
    lost(),
    Response.json(group),
    denied("CANNOT_MESSAGE", 403),
  );
  expect((await renameDm("c_9", "평일 스쿼드")).name).toBe("평일 스쿼드");
  await expect(renameDm("c_9", "평일 스쿼드")).rejects.toThrow("연결 끊김");
  await expect(addDmMembers("c_9", ["u_4"])).rejects.toThrow("연결 끊김");
  // 거절은 결과가 분명하므로 다시 읽지 않는다.
  await expect(addDmMembers("c_9", ["u_4"])).rejects.toThrow("CANNOT_MESSAGE");
  expect(calls().map(([path]) => path)).toEqual([
    "PATCH /dms/c_9",
    "GET /dms/c_9",
    "PATCH /dms/c_9",
    "GET /dms/c_9",
    "POST /dms/c_9/members",
    "GET /dms/c_9",
    "POST /dms/c_9/members",
  ]);
});

test("나가기 응답이 끊기면 그룹이 아직 보이는지로 결과를 정한다", async () => {
  const lost = () => new TypeError("연결 끊김");
  stub(lost(), denied("FORBIDDEN", 403));
  await expect(leaveDm("c_9")).resolves.toBeUndefined();
  stub(denied("FORBIDDEN", 403));
  await expect(leaveDm("c_9")).resolves.toBeUndefined();
  stub(lost(), Response.json(group));
  await expect(leaveDm("c_9")).rejects.toThrow("연결 끊김");
  // 확인도 못 했으면 나갔다고 하지 않는다.
  stub(lost(), lost());
  await expect(leaveDm("c_9")).rejects.toThrow("연결 끊김");
});

test("오류 안내는 코드로 고르고 결과를 모르면 그렇게 알린다", () => {
  expect(dmError(new ApiError("CANNOT_MESSAGE", 403))).toBe(
    "이 사용자에게 메시지를 보낼 수 없어요.",
  );
  expect(
    dmError(new ApiError("INVALID_REQUEST", 422), { INVALID_REQUEST: "이름" }),
  ).toBe("이름");
  expect(dmError(new TypeError("연결 끊김"))).toBe("결과를 확인하지 못했어요.");
  expect(dmError(new ApiError("CANNOT_MESSAGE", 403))).not.toContain("차단");
});
