// @vitest-environment node
import { readdirSync } from "node:fs";
import { build } from "vite";
import { expect, test, vi } from "vitest";

// 화면에서 보이지 않아도 지연 로딩 파일에 시안이 들어가면 함께 배포된다.
test("배포 빌드의 모든 청크에서 개발 시안과 예시 데이터를 제외한다", async () => {
  vi.stubEnv("NODE_ENV", "production");
  try {
    // public의 파일은 코드에서 참조하지 않아도 dist에 복사된다.
    const assets = readdirSync("public");
    expect(assets).not.toContain("artwork.svg");
    expect(assets).not.toContain("robot.svg");
    const result = await build({
      mode: "production",
      logLevel: "silent",
      build: { write: false },
    });
    if (!("output" in result)) throw new Error("웹 번들 하나를 예상했어요.");
    const chunks = result.output.filter((item) => item.type === "chunk");
    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks) {
      const included = Object.entries(chunk.modules)
        .filter(([, info]) => info.renderedLength > 0)
        .map(([path]) => path.replaceAll("\\", "/"));
      expect(
        included.filter((path) =>
          /\/src\/(app\/(store|DevRoutes|views|fixtures|screens)\.|shared\/layouts\/)/.test(
            path,
          ),
        ),
      ).toEqual([]);
      expect(chunk.code).not.toMatch(
        /시연|랭크 스쿼드|도윤의 파티|에란겔이네|두 명 따라온다|demo-host|demo-party-invite|7K2M9Q|4V7-G6N|guest-v6|뒤에서 차 소리가 들려요|artwork\.svg|robot\.svg/,
      );
    }
  } finally {
    vi.unstubAllEnvs();
  }
}, 15000);
