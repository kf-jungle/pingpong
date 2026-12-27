import { expect, test, vi } from "vitest";
import { read, update } from "../../app/store";
import { ApiError } from "../../shared/api/client";
import { checkInvite, useInvitation } from "./invitation";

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
  update({ code: "012345" });
  await checkInvite(go);
  expect(go).toHaveBeenCalledWith("code-error");
});

test("조회 횟수 제한 시 화면을 유지하고 재시도를 안내한다", async () => {
  request.mockRejectedValueOnce(new ApiError("TOO_MANY_REQUESTS", 429));
  const go = vi.fn();
  update({ code: "012345" });
  await checkInvite(go);
  expect(go).not.toHaveBeenCalled();
  expect(read().notice).toContain("잠시 후 다시 시도");
});

test.each(["성공", "만료", "요청 제한"])(
  "같은 코드를 다시 확인하면 이전 요청의 늦은 %s 응답을 무시한다",
  async (result) => {
    const go = vi.fn();
    update({ code: "012345", notice: "" });
    // 취소 신호를 무시하고 뒤늦게 도착하는 응답도 화면을 바꾸면 안 된다.
    let finish!: () => void;
    const delayed = new Promise<void>((resolve) => (finish = resolve));
    request.mockImplementationOnce(async () => {
      await delayed;
      if (result === "만료") throw new ApiError("INVITE_EXPIRED", 410);
      if (result === "요청 제한") throw new ApiError("TOO_MANY_REQUESTS", 429);
      return { name: "이전 방" };
    });
    const previous = checkInvite(go);
    const signal = request.mock.lastCall?.[2].signal;
    request.mockResolvedValueOnce({ name: "최신 방" });
    await checkInvite(go);
    finish();
    await previous;

    expect(signal.aborted).toBe(true);
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith("code-ok");
    expect(useInvitation.getState().pending?.preview?.name).toBe("최신 방");
    expect(useInvitation.getState().failure).toBeNull();
    expect(read().notice).toBe("");
  },
);
