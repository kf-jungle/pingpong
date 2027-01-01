import { afterEach, expect, it, vi } from "vitest";
import {
  bindVoiceOwner,
  forgetSample,
  restoreAccountVoice,
  saveSample,
  useReadySample,
  useSample,
  useVoiceOwner,
} from "./sample";

const profile = (user: string, sample: string | null) =>
  Response.json({ user_id: user, voice_sample_id: sample });

afterEach(() => {
  bindVoiceOwner(null);
  saveSample(null);
  vi.unstubAllGlobals();
});

it("게스트 임시 등록과 계정 목소리를 분리하고 새 로그인 세션에서만 복원한다", async () => {
  saveSample("vs_guest");
  expect(sessionStorage.getItem("pingpong.voiceUpload")).toContain("vs_guest");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => profile("u_a", "vs_a")),
  );
  await restoreAccountVoice("u_a");
  expect(useReadySample.getState()).toBe("vs_a");
  expect(sessionStorage.getItem("pingpong.voiceUpload")).toBeNull();
  bindVoiceOwner(null);
  expect(useSample.getState()).toBeNull();
  await restoreAccountVoice("u_a");
  expect(useSample.getState()).toBe("vs_a");
  bindVoiceOwner("u_b");
  await restoreAccountVoice("u_b");
  expect(useVoiceOwner.getState()).toBe("u_b");
  expect(useReadySample.getState()).toBeNull();
});

it("삭제나 계정 전환 전의 늦은 응답이 목소리를 되살리지 않는다", async () => {
  const fetcher = vi.fn(async () => profile("u_a", "vs_a"));
  vi.stubGlobal("fetch", fetcher);
  await restoreAccountVoice("u_a");
  const deleting = restoreAccountVoice("u_a");
  forgetSample("vs_a", "deleted");
  await deleting;
  expect(useSample.getState()).toBeNull();
  const previous = restoreAccountVoice("u_a");
  bindVoiceOwner("u_b");
  await previous;
  expect(useVoiceOwner.getState()).toBe("u_b");
  expect(useSample.getState()).toBeNull();
});

it("계정 첫 조회 중 다른 탭에서 삭제한 목소리는 늦게 도착해도 표시하지 않는다", async () => {
  bindVoiceOwner("u_a");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => profile("u_a", "vs_deleted")),
  );
  const loading = restoreAccountVoice("u_a");
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: "pingpong.deletedVoice",
      newValue: "vs_deleted",
    }),
  );
  await loading;
  expect(useReadySample.getState()).toBeNull();
  expect(useSample.getState()).toBeNull();
});

it("다른 샘플의 삭제 알림은 현재 계정의 목소리 복원을 가로막지 않는다", async () => {
  bindVoiceOwner("u_a");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => profile("u_a", "vs_current")),
  );
  const loading = restoreAccountVoice("u_a");
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: "pingpong.deletedVoice",
      newValue: "vs_old",
    }),
  );
  await loading;
  expect(useReadySample.getState()).toBe("vs_current");
});
