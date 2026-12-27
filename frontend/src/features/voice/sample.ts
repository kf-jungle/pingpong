import { create } from "zustand";
import { clearBoundConsent } from "./roomVoiceSession";

// 탭에는 임시 ID와 만료 시각, 준비 여부만 둔다. 저장소가 차단되면 메모리에서만 유지한다.
const key = "pingpong.voiceUpload";
const lifetime = 60 * 60 * 1000;
export const useSample = create<string | null>(() => null);
export const useReadySample = create<string | null>(() => null);
export function markReady(id: string) {
  if (useSample.getState() !== id) return;
  useReadySample.setState(id, true);
  saveSample(id, deadline);
}
let deadline = 0;
let timer: number | undefined;

export function saveSample(
  id: string | null,
  expiresAt = Date.now() + lifetime,
) {
  deadline = expiresAt;
  window.clearTimeout(timer);
  const previous = useSample.getState();
  if (!id && previous) clearBoundConsent(previous);
  if (useSample.getState() !== id) useReadySample.setState(null, true);
  useSample.setState(id, true);
  if (id)
    timer = window.setTimeout(() => saveSample(null), expiresAt - Date.now());
  try {
    if (id)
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
      remaining > 0 &&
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

const deletedKey = "pingpong.deletedVoice";
window.addEventListener("storage", (event) => {
  if (event.key !== deletedKey || !event.newValue) return;
  // 현재 방에서 쓰는 샘플과 이 탭에서 새로 올린 샘플은 다를 수 있다.
  clearBoundConsent(event.newValue);
  if (event.newValue === useSample.getState()) saveSample(null);
});
export function forgetSample(id: string) {
  if (useSample.getState() === id) saveSample(null);
  try {
    localStorage.setItem(deletedKey, id);
    localStorage.removeItem(deletedKey);
  } catch {
    // 저장소가 막혀 있어도 서버가 다음 요청을 거부한다.
    return;
  }
}
