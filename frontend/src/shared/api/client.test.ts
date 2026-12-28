/// <reference types="node" />
// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { getResponse, http, HttpResponse } from "msw";
import { invitePreview } from "../../features/onboarding/invitation";
import { parseChecklist } from "./checklist";
import { endpoints, events } from "./catalog";
import { apiPath, createApi } from "./client";

test("체크리스트 ID는 중복 없이 모든 REST 경로와 이벤트를 포함한다", () => {
  const md = readFileSync(
    new URL("../../../../docs/api-integration.md", import.meta.url),
    "utf8",
  );
  const rows = parseChecklist(md),
    ids = rows.map((r) => r.id);
  expect(new Set(ids).size).toBe(rows.length);
  expect(ids.filter((i) => i.startsWith("R")).sort()).toEqual(
    Object.keys(endpoints).sort(),
  );
  expect(ids.filter((i) => i.startsWith("W")).sort()).toEqual(
    events.map((e) => e.id).sort(),
  );
  for (const [id, endpoint] of Object.entries(endpoints)) {
    const row = rows.find((r) => r.id === id);
    expect(row?.text).toContain(endpoint.method + " " + endpoint.path);
    expect(row?.owner).toBe(endpoint.owner);
  }
  expect(
    parseChecklist("| O | R001 | P0 | GET | login | 설명 | PR |")[0].complete,
  ).toBe(true);
});
test("초대 코드 앞자리 0과 경로 문자를 보존하고 초대 조회 응답을 검증한다", async () => {
  const request = createApi(async (path, init) => {
    const data = await getResponse(
      [
        http.get("https://example.test/api/v1/invites/:code", ({ params }) =>
          params.code === "012345"
            ? HttpResponse.json({
                game: "pubg",
                map: "erangel",
                langs: ["ko", "en"],
                name: "랭크",
                participants: 3,
                capacity: 4,
              })
            : HttpResponse.json({ code: "INVITE_NOT_FOUND" }, { status: 404 }),
        ),
      ],
      new Request("https://example.test" + path, init),
    );
    if (!data) throw new Error("모의 응답 누락");
    return data;
  });
  expect(apiPath("R025", { params: { code: "ab/c" } })).toBe(
    "/api/v1/invites/ab%2Fc",
  );
  await expect(
    request("R025", invitePreview, { params: { code: "012345" } }),
  ).resolves.toMatchObject({ name: "랭크", participants: 3 });
  await expect(
    request("R025", invitePreview, { params: { code: "123456" } }),
  ).rejects.toMatchObject({ code: "INVITE_NOT_FOUND" });
});
test("스키마와 다른 응답은 화면 상태에 넣지 않는다", async () => {
  const request = createApi(async () => Response.json({ room_id: 1 }));
  await expect(
    request("R025", invitePreview, { params: { code: "123456" } }),
  ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

test.each([401, 403, 404])(
  "HTTP %i 응답 본문이 끊겨도 거절 상태를 보존한다",
  async (status) => {
    const stream = new ReadableStream({
      start(controller) {
        controller.error(new TypeError("terminated"));
      },
    });
    const request = createApi(async () => new Response(stream, { status }));
    await expect(
      request("R025", invitePreview, { params: { code: "123456" } }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE", status });
  },
);
