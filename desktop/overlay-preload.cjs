const { contextBridge, ipcRenderer } = require("electron");

if (process.isMainFrame && location.origin === "https://ping-pong.tech") {
  contextBridge.exposeInMainWorld("pingpongOverlay", (state) => {
    ipcRenderer.send("overlay:state", state);
  });
}
