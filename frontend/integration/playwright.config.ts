import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:5196";

// 시안용 브라우저 시험과 분리한다. Vite가 로컬의 실제 Spring API로 요청을 전달한다.
export default defineConfig({
  testDir: ".",
  testMatch: "room-entry.pw.ts",
  outputDir: "../test-results/room-entry",
  use: {
    baseURL,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    },
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5196 --strictPort",
    cwd: "..",
    url: baseURL,
  },
});
