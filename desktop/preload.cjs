const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame && location.origin === "https://ping-pong.tech") {
  contextBridge.exposeInMainWorld("pingpongDesktop", {
    call(active) {
      ipcRenderer.send("call", active === true);
    },
    shortcuts(keys, strict) {
      return ipcRenderer.invoke("shortcuts", keys, strict);
    },
    onShortcut(listener) {
      const receive = (_, id, key) => listener(id, key);
      ipcRenderer.on("shortcut", receive);
      return () => ipcRenderer.removeListener("shortcut", receive);
    },
    agentStatus(status, ms) {
      ipcRenderer.send("agent-status", status, ms);
    },
    toggleOverlay() {
      ipcRenderer.send("toggle-overlay");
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
