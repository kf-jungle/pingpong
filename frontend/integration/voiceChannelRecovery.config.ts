import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:5216";
export default defineConfig({
  testDir: ".",
  testMatch: "voiceChannelRecovery.pw.ts",
  use: {
    baseURL,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    },
  },
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 5216 --strictPort",
    cwd: "..",
    url: baseURL,
  },
});
