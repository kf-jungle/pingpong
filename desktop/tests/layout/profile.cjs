const { ipcRenderer } = require("electron");
window.addEventListener("DOMContentLoaded", () => {
  const el = (id) => document.getElementById(id);
  el("name").oninput = (e) =>
    ipcRenderer.send("profile", "name", e.target.value);
  el("select").onclick = () => ipcRenderer.send("profile", "select");
  el("remove").onclick = () => ipcRenderer.send("profile", "remove");
  ipcRenderer.on("current", (_, name, url) => {
    if (document.activeElement !== el("name")) el("name").value = name;
    el("photo").textContent =
      new Intl.Segmenter().segment(name).containing(0)?.segment ?? "";
    if (url) {
      const img = new Image();
      img.src = url;
      el("photo").replaceChildren(img);
    }
  });
  ipcRenderer.send("profile", "ready");
});
