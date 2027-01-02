import { displayStyles } from "./displayStyles.ts";
import { readFile } from "node:fs/promises";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  css: { postcss: { plugins: [displayStyles] } },
  plugins: [
    react(),
    {
      name: "pingpong-checklist",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use(
          "/__pingpong/checklist",
          async (req, res, next) => {
            if (req.method !== "GET" || req.url !== "/") return next();
            try {
              const md = await readFile(
                new URL("../docs/api-integration.md", import.meta.url),
                "utf8",
              );
              res.setHeader("Content-Type", "text/plain; charset=utf-8");
              res.setHeader("Cache-Control", "no-store");
              res.end(md);
            } catch (error) {
              next(error);
            }
          },
        );
      },
    },
  ],
  // 저장소 루트의 .env 하나만 쓴다. VITE_ 로 시작하는 값만 브라우저에 들어간다.
  envDir: "..",
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules\/(react|react-dom|scheduler|react-router)\//,
            },
            { name: "ui-layouts", test: /src\/shared\/layouts\// },
          ],
        },
      },
    },
  },
  server: {
    fs: { allow: [".", "../contracts/examples"] },
    proxy: {
      "/api": "http://localhost:8080",
      "/ws": { target: "ws://localhost:8080", ws: true },
    },
  },
  test: { environment: "jsdom" },
});
