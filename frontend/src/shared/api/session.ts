import type { Transport } from "./client";

// 배포 웹과 API는 호스트가 다르다. 개발 환경은 같은 출처의 프록시를 쓴다.
export const sessionFetch: Transport = (path, init) => {
  const origin =
    globalThis.location?.origin === "https://ping-pong.tech"
      ? "https://api.ping-pong.tech"
      : "";
  return fetch(origin + path, { ...init, credentials: "include" });
};
