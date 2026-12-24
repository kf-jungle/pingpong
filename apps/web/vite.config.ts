import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // 저장소 루트의 .env 하나만 쓴다. VITE_ 로 시작하는 값만 브라우저에 들어간다.
  envDir: "../..",
  server: {
    proxy: {
      "/api": "http://localhost:8080",
      "/ws": { target: "ws://localhost:8080", ws: true },
    },
  },
  test: { environment: "jsdom" },
});
