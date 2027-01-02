import { useSyncExternalStore } from "react";

const phoneWidth = "(max-width: 760px)";

export const isPhone = () => window.matchMedia?.(phoneWidth).matches ?? false;

function watch(changed: () => void) {
  const query = window.matchMedia?.(phoneWidth);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
}

/** 화면 폭이 휴대폰만큼 좁은지. 폭이 바뀌면 다시 그린다. */
export const usePhone = () => useSyncExternalStore(watch, isPhone);
