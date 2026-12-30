const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame && location.origin === "https://ping-pong.tech") {
  contextBridge.exposeInMainWorld("pingpongDesktop", {
    call(active) {
      ipcRenderer.send("call", active === true);
    },
  });
}
