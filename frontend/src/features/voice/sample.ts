import { voiceFetch, type DeleteOutcome } from "./voiceApi";
import { z } from "zod";
import { create } from "zustand";
import { clearBoundConsent } from "./roomVoiceSession";

// 탭에는 임시 ID와 만료 시각, 준비 여부만 둔다. 저장소가 차단되면 메모리에서만 유지한다.
const key = "pingpong.voiceUpload";
const lifetime = 60 * 60 * 1000;
// 계정용 ID는 로그인 세션으로만 복원한다. 게스트의 탭 저장소와 섞지 않는다.
export const useVoiceOwner = create<string | null>(() => null);
export const useAutoVoice = create<boolean | null>(() => null);
let revision = 0;
export async function changeAutoVoice(owner: string, enabled: boolean) {
  const response = await voiceFetch("/api/v1/voice-profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: owner, auto_voice: enabled }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("AUTO_VOICE");
  if (useVoiceOwner.getState() === owner) {
    revision++;
    useAutoVoice.setState(enabled, true);
  }
}
export const useSample = create<string | null>(() => null);
export const useReadySample = create<string | null>(() => null);
export function markReady(id: string) {
  if (useSample.getState() !== id) return;
  useReadySample.setState(id, true);
  saveSample(id, deadline);
}
let deadline = 0;
let timer: number | undefined;
let checking: AbortController | undefined;

// 주소 발급 한 시간 뒤에도 통화에 연결된 녹음은 서버가 보관한다.
// 일시적인 네트워크 오류만으로 이 탭의 삭제 수단을 없애지 않는다.
async function checkExpiry(id: string) {
  const controller = new AbortController();
  checking = controller;
  const response = await voiceFetch(
    `/api/v1/voice-samples/${encodeURIComponent(id)}/availability`,
    {
      cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
    },
  ).catch(() => null);
  if (controller.signal.aborted || useSample.getState() !== id) return;
  if (response?.status === 422 || response?.status === 404) {
    // 자동 만료는 사용자가 동의를 철회한 것이 아니다.
    saveSample(null);
    return;
  }
  timer = window.setTimeout(() => void checkExpiry(id), 60000);
}

export function saveSample(
  id: string | null,
  expiresAt = Date.now() + lifetime,
) {
  revision++;
  deadline = expiresAt;
  window.clearTimeout(timer);
  checking?.abort();
  if (useSample.getState() !== id) useReadySample.setState(null, true);
  useSample.setState(id, true);
  const temporary = id && !useVoiceOwner.getState();
  if (temporary)
    timer = window.setTimeout(
      () => void checkExpiry(id),
      Math.max(0, expiresAt - Date.now()),
    );
  try {
    if (temporary)
      sessionStorage.setItem(
        key,
        JSON.stringify({
          id,
          expiresAt,
          ready: useReadySample.getState() === id,
        }),
      );
    else sessionStorage.removeItem(key);
  } catch {
    // 저장 실패와 관계없이 현재 탭에서 직접 삭제할 수 있다.
    return;
  }
}

function restoreSample() {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    // 만료 시각 없이 ID만 저장한 초기 버전도 직접 삭제할 기회를 남긴다.
    if (/^vs_[\w-]+$/.test(raw)) return saveSample(raw);
    const value = JSON.parse(raw);
    const remaining = value?.expiresAt - Date.now();
    if (
      typeof value?.id === "string" &&
      /^vs_[\w-]+$/.test(value.id) &&
      Number.isSafeInteger(value.expiresAt) &&
      value.expiresAt > 0 &&
      remaining <= lifetime
    ) {
      saveSample(value.id, value.expiresAt);
      if (value.ready === true) markReady(value.id);
      return;
    }
    saveSample(null);
  } catch {
    saveSample(null);
  }
}

restoreSample();

const profile = z.object({
  user_id: z.string().min(1).nullable(),
  auto_voice: z.boolean().default(false),
  voice_sample_id: z
    .string()
    .regex(/^vs_[\w-]+$/)
    .nullable(),
});

export function bindVoiceOwner(owner: string | null) {
  if (useVoiceOwner.getState() !== owner) {
    saveSample(null);
    useAutoVoice.setState(null, true);
    useVoiceOwner.setState(owner, true);
  }
}

export async function readVoiceProfile() {
  const response = await voiceFetch("/api/v1/voice-profile", {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("VOICE_PROFILE");
  return profile.parse(await response.json());
}

// 가장 최근의 계정 조회가 진행되는 동안 받은 삭제 알림만 기억한다.
let deletedDuringLookup: Set<string> | undefined;

export async function restoreAccountVoice(expected?: string | null) {
  const request = ++revision;
  const deleted = new Set<string>();
  deletedDuringLookup = deleted;
  const {
    user_id: user,
    voice_sample_id: id,
    auto_voice,
  } = await readVoiceProfile().finally(() => {
    if (deletedDuringLookup === deleted) deletedDuringLookup = undefined;
  });
  if (request !== revision || (expected !== undefined && expected !== user))
    return;
  bindVoiceOwner(user);
  if (id && deleted.has(id)) {
    useAutoVoice.setState(false, true);
    return;
  }
  useAutoVoice.setState(user ? auto_voice : null, true);
  if (!user || (useSample.getState() && !useReadySample.getState() && !id))
    return;
  saveSample(id);
  if (id) markReady(id);
}

const deletedKey = "pingpong.deletedVoice";
window.addEventListener("storage", (event) => {
  if (event.key !== deletedKey || !event.newValue) return;
  // 현재 방에서 쓰는 샘플과 이 탭에서 새로 올린 샘플은 다를 수 있다.
  deletedDuringLookup?.add(event.newValue);
  clearBoundConsent(event.newValue);
  if (event.newValue === useSample.getState()) forgetLocalSample();
});
function forgetLocalSample() {
  if (useVoiceOwner.getState() && useReadySample.getState())
    useAutoVoice.setState(false, true);
  saveSample(null);
}
export function forgetSample(id: string, outcome: DeleteOutcome) {
  if (useSample.getState() === id) forgetLocalSample();
  // 세션이 달라서 보이지 않는 녹음까지 다른 탭에서 삭제 처리하지 않는다.
  if (outcome === "not_found") return;
  clearBoundConsent(id);
  try {
    localStorage.setItem(deletedKey, id);
    localStorage.removeItem(deletedKey);
  } catch {
    // 저장소가 막혀 있어도 서버가 다음 요청을 거부한다.
    return;
  }
}
