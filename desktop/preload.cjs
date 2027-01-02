const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame && location.origin === "https://ping-pong.tech") {
  contextBridge.exposeInMainWorld("pingpongDesktop", {
    call(active) {
      ipcRenderer.send("call", active === true);
    },
    watchKey(code) {
      return ipcRenderer.invoke(
        "talk-key",
        typeof code === "string" ? code : null,
      );
    },
    onKey(listener) {
      ipcRenderer.removeAllListeners("talk-key");
      ipcRenderer.on("talk-key", (_, down) => listener(down === true));
    },
  });
}
