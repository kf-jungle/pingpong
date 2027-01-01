import { afterEach, expect, test, vi } from "vitest";
import { resolveInvite } from "./roomInviteApi";

afterEach(() => vi.unstubAllGlobals());

function resolve(response: unknown) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(response)));
  return resolveInvite("inv_1", new AbortController().signal);
}

test("R140은 ACTIVE와 유효한 코드가 모두 있을 때만 참여 코드를 전달한다", async () => {
  await expect(resolve({ invite_code: "test" })).rejects.toThrow(
    "INVALID_RESPONSE",
  );
  await expect(resolve({ status: "ACTIVE" })).rejects.toThrow(
    "INVALID_RESPONSE",
  );
  await expect(
    resolve({ status: "ACTIVE", invite_code: "test" }),
  ).resolves.toEqual({
    status: "ACTIVE",
    code: "test",
  });
  await expect(resolve({ status: "EXPIRED" })).resolves.toEqual({
    status: "EXPIRED",
  });
});
