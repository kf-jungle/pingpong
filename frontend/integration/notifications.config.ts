import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:5214";
export default defineConfig({
  testDir: ".",
  testMatch: "notifications.pw.ts",
  use: { baseURL },
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 5214 --strictPort",
    cwd: "..",
    url: baseURL,
  },
});
