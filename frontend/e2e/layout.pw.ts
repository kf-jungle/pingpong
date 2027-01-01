import { test, expect } from "@playwright/test";
import rooms from "../../contracts/room/public-rooms.response.json" with { type: "json" };

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [1024, 768],
  [900, 600],
]) {
  test(
    "화면 목록 전체의 표시와 조작 영역 점검 · " + width + "×" + height,
    async ({ page }) => {
      test.setTimeout(120000);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.name));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push("콘솔 오류");
      });
      // 가입 다음 화면인 홈에서도 로그인 세션에 의존하지 않고 실제 목록을 배치한다.
      // 조회 실패와 로그인 만료는 publicParties.pw.ts에서 별도로 검사한다.
      await page.route(/\/api\/v1\/rooms(?:\?.*)?$/, (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ json: rooms })
          : route.continue(),
      );
      await page.route("**/api/v1/voice-profile", (route) =>
        route.fulfill({
          json: { user_id: null, voice_sample_id: null, auto_voice: false },
        }),
      );
      await page.setViewportSize({ width, height });
      await page.goto("/dev/screens");
      const links = page.locator(".dev-row");
      await expect(links).toHaveCount(143);
      const hrefs = await links.evaluateAll((els) =>
        els.map((el) => el.getAttribute("href")),
      );
      expect(new Set(hrefs).size).toBe(143);
      for (const href of hrefs) {
        await page
          .locator('a.dev-row[href="' + href + '"]')
          .evaluate((el: HTMLAnchorElement) => el.click());
        await page.waitForFunction(
          () => document.querySelector(".sc")?.childElementCount,
        );
        const issues = await page.evaluate(async (paths) => {
          await document.fonts.ready;
          // 드로어의 진입 애니메이션 도중에는 아직 화면 밖에 있는 버튼이 있다.
          await Promise.allSettled(
            document
              .getAnimations()
              .filter(
                (a) =>
                  a.effect &&
                  Number(a.effect.getComputedTiming().endTime) < 800,
              )
              .map((a) => a.finished),
          );
          const root = document.querySelector<HTMLElement>(".sc")!;
          const issues: string[] = [];
          if (!root.innerText.trim()) issues.push("빈 화면");
          if (
            document.documentElement.scrollWidth > innerWidth + 2 ||
            document.documentElement.scrollHeight > innerHeight + 2
          )
            issues.push("페이지 넘침");
          const scope =
            root.querySelector("[role=dialog]:not([hidden]):not([inert] *)") ??
            root;
          for (const el of scope.querySelectorAll<HTMLElement>(
            "button,input,select,h1,h2,textarea",
          )) {
            if (
              el.closest("[hidden],[inert]") ||
              (el.closest("details:not([open])") && !el.closest("summary"))
            )
              continue;
            const rect = el.getBoundingClientRect(),
              style = getComputedStyle(el);
            if (
              !rect.width ||
              !rect.height ||
              style.visibility === "hidden" ||
              style.opacity === "0"
            )
              continue;
            if (
              el.tagName === "BUTTON" &&
              !(
                el.innerText.trim() ||
                el.getAttribute("aria-label") ||
                el.getAttribute("aria-labelledby") ||
                el.title ||
                el.querySelector("img[alt]")
              )
            )
              issues.push("버튼 이름 없음 " + el.className);
            const outsideX = rect.left < -3 || rect.right > innerWidth + 3;
            const outsideY = rect.top < -5 || rect.bottom > innerHeight + 3;
            let scrollX = false,
              scrollY = false;
            for (
              let p = el.parentElement;
              p && p !== root;
              p = p.parentElement
            ) {
              const st = getComputedStyle(p);
              if (
                ["auto", "scroll"].includes(st.overflowY) &&
                p.scrollHeight > p.clientHeight + 2
              )
                scrollY = true;
              if (
                ["auto", "scroll"].includes(st.overflowX) &&
                p.scrollWidth > p.clientWidth + 2
              )
                scrollX = true;
            }
            if ((outsideX && !scrollX) || (outsideY && !scrollY))
              issues.push("화면 밖 " + el.tagName + "." + el.className);
            if (el.matches(".pa-link") && el.scrollWidth > el.clientWidth + 4)
              issues.push("초대 링크 잘림");
          }
          for (const button of root.querySelectorAll<HTMLElement>(
            "[data-go]",
          )) {
            const destination = button.dataset.go;
            if (destination && !paths.includes("/screens/" + destination))
              issues.push("등록되지 않은 화면 " + destination);
            if (destination === "slash")
              issues.push("명령어 목록으로 강제 이동");
          }
          return issues;
        }, hrefs);
        if (issues.length)
          errors.push(href + " " + [...new Set(issues)].join(", "));
        await page.goBack();
        await page.waitForFunction(
          () => document.querySelectorAll(".dev-row").length === 143,
        );
      }
      expect(errors).toEqual([]);
    },
  );
}
