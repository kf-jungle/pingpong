import type { Transport } from "./client";

// 배포 웹과 API는 호스트가 다르다. 개발 환경은 같은 출처의 프록시를 쓴다.
export function apiOrigin() {
  return globalThis.location?.origin === "https://ping-pong.tech"
    ? "https://api.ping-pong.tech"
    : "";
}

export const sessionFetch: Transport = (path, init) =>
  fetch(apiOrigin() + path, { ...init, credentials: "include" });
