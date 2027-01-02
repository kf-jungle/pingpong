const { contextBridge, ipcRenderer } = require("electron");

if (
  process.isMainFrame &&
  location.protocol === "file:" &&
  location.pathname.endsWith("/lab.html")
) {
  contextBridge.exposeInMainWorld("lab", {
    preview: (request) => ipcRenderer.invoke("lab:preview", request),
    cancel: () => ipcRenderer.send("lab:cancel"),
  });
} else if (
  process.isMainFrame &&
  location.protocol === "file:" &&
  location.pathname.endsWith("/panel.html")
) {
  contextBridge.exposeInMainWorld("receiver", {
    state: () => ipcRenderer.invoke("solo:state"),
    open: () => ipcRenderer.send("solo:control", "open"),
    lab: () => ipcRenderer.send("solo:control", "lab"),
    start: (settings) => ipcRenderer.send("solo:control", "start", settings),
    stop: (epoch, code) =>
      ipcRenderer.send("solo:control", "stop", { epoch, code }),
    frame: (epoch, pcm) => ipcRenderer.send("solo:frame", epoch, pcm),
    listen: (receive) =>
      ipcRenderer.on("solo:event", (_e, data) => receive(data)),
  });
}
