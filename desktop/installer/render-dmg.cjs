// macOS에서 frontend의 Playwright로 일반 및 Retina 배경을 함께 만든다.
const { chromium } = require("../../frontend/node_modules/playwright");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
process.chdir(__dirname);
fs.mkdirSync("../dist", { recursive: true });
const logo = fs.readFileSync("../../frontend/public/wordmark.svg", "utf8");
const wave = Array.from({ length: 81 }, (_, i) => {
  const x = i * 7.5,
    d = Math.min(x, 600 - x);
  const h =
    4 +
    Math.round(
      (45 + 30 * Math.cos(d / 18) + 23 * Math.sin(d / 8)) * Math.exp(-d / 85),
    );
  return (
    '<rect rx="2" x="' +
    (x - 2) +
    '" y="' +
    (354 - h / 2) +
    '" width="4" height="' +
    h +
    '"/>'
  );
}).join("");
const pageHtml = `<!doctype html><meta charset=utf-8><style>
body{margin:0;text-align:center;background:#ebe6ff;height:368px}
body>svg:first-child{width:220px;height:auto;margin:55px 0 0}
.art{position:absolute;inset:0}
</style>${logo}
<svg class="art" width="600" height="368" fill="none">
<g fill="#7542f3" opacity=".2">${wave}</g>
<g transform="translate(0 -18)" stroke="#6015ef" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">
<path d="M270 223v6" opacity=".28"/><path d="M280 216v20" opacity=".55"/><path d="M290 210v32" opacity=".78"/>
<path d="M300 226h32m-12-12 12 12-12 12"/></g>
</svg>`;
(async () => {
  const browser = await chromium.launch();
  try {
    for (const scale of [1, 2]) {
      const page = await browser.newPage({
        viewport: { width: 600, height: 368 },
        deviceScaleFactor: scale,
      });
      await page.setContent(pageHtml);
      await page.screenshot({
        path: path.join("../dist", "install" + scale + ".png"),
      });
    }
    execFileSync("tiffutil", [
      "-cathidpicheck",
      "../dist/install1.png",
      "../dist/install2.png",
      "-out",
      "background.tiff",
    ]);
  } finally {
    await browser.close();
  }
})();
