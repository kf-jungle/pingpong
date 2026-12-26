import { create } from "zustand";

// 탭에는 임시 ID와 만료 시각만 둔다. 저장소가 차단되면 메모리에서만 유지한다.
const key = "pingpong.voiceUpload";
const lifetime = 60 * 60 * 1000;
export const useSample = create<string | null>(() => null);
let timer: number | undefined;

export function saveSample(
  id: string | null,
  expiresAt = Date.now() + lifetime,
) {
  window.clearTimeout(timer);
  useSample.setState(id, true);
  if (id)
    timer = window.setTimeout(() => saveSample(null), expiresAt - Date.now());
  try {
    if (id) sessionStorage.setItem(key, JSON.stringify({ id, expiresAt }));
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
    )
      return saveSample(value.id, value.expiresAt);
    saveSample(null);
  } catch {
    saveSample(null);
  }
}

restoreSample();
