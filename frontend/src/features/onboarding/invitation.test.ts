import { expect, test, vi } from "vitest";
import { read } from "../../app/store";
import { ApiError } from "../../shared/api/client";
import { checkInvite } from "./invitation";

const request = vi.hoisted(() => vi.fn());
vi.mock("../../shared/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../shared/api/client")>()),
  createApi: () => request,
}));

test.each([
  ["INVITE_NOT_FOUND", 404],
  ["INVITE_EXPIRED", 410],
] as const)("%s이면 초대 코드 오류 화면으로 이동한다", async (code, status) => {
  request.mockRejectedValueOnce(new ApiError(code, status));
  const go = vi.fn();
  await checkInvite(go);
  expect(go).toHaveBeenCalledWith("code-error");
});

test("조회 횟수 제한 시 화면을 유지하고 재시도를 안내한다", async () => {
  request.mockRejectedValueOnce(new ApiError("TOO_MANY_REQUESTS", 429));
  const go = vi.fn();
  await checkInvite(go);
  expect(go).not.toHaveBeenCalled();
  expect(read().notice).toContain("잠시 후 다시 시도");
});
