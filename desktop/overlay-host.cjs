const path = require("node:path");
const overlay = require("./overlay.cjs");

// 통화 창을 만든 뒤 첫 페이지를 불러오기 전에 한 번 연결한다.
function attachOverlay(web, isCalling, refreshMenu) {
  const preload = web.session.registerPreloadScript({
    type: "frame",
    filePath: path.join(__dirname, "overlay-preload.cjs"),
  });
  overlay.onMenuChanged(refreshMenu);
  web.ipc.on("overlay:state", (event, state) => {
    if (
      !event.senderFrame ||
      event.senderFrame !== web.mainFrame ||
      !web.mainFrame.url.startsWith("https://ping-pong.tech/")
    )
      return;
    if (!state || !isCalling()) return overlay.clear();
    overlay.update(state);
  });
  web.on("did-start-navigation", (_, _url, inPlace, main) => {
    if (main && !inPlace) overlay.clear();
  });
  web.on("render-process-gone", overlay.clear);
  const session = web.session;
  web.once("destroyed", () => {
    session.unregisterPreloadScript(preload);
    overlay.clear();
  });
  return overlay.menu;
}
module.exports = { attachOverlay };
