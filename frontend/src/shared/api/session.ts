import type { Transport } from "./client";

const deployed = () => globalThis.location?.origin === "https://ping-pong.tech";

// 배포 웹과 API는 호스트가 다르다. 개발 환경은 같은 출처의 프록시를 쓴다.
export function apiOrigin() {
  return deployed() ? "https://api.ping-pong.tech" : "";
}

/** 통화는 API 서버를 거치지 않고 브라우저가 LiveKit에 바로 연결한다. */
export function livekitUrl(): string {
  return deployed()
    ? "wss://livekit.ping-pong.tech"
    : (import.meta.env.VITE_LIVEKIT_URL ?? "ws://localhost:7880");
}

export const sessionFetch: Transport = (path, init) =>
  fetch(apiOrigin() + path, { ...init, credentials: "include" });
