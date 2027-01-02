const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("game", {
  mac: process.platform === "darwin",
  request: (cfg) => ipcRenderer.send("game:request", cfg),
  subscribe: (fn) =>
    ipcRenderer.on("game:update", (_event, value) => fn(value)),
});
