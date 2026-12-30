const { ipcRenderer } = require("electron");

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
let editing = false;
let lastPoint;
function showCursor(x, y) {
  const icon = document.getElementById("moveCursor");
  const active =
    editing &&
    (document.body.classList.contains("dragging") ||
      document.elementFromPoint(x, y)?.matches("section"));
  icon.hidden = !active;
  document.body.classList.toggle("moving", !!active);
  if (!active) return;
  // Keep all four arrows visible even at the outside pixel of the window.
  const left = Math.max(0, Math.min(innerWidth - 26, x - 13));
  const top = Math.max(0, Math.min(innerHeight - 26, y - 13));
  icon.style.transform = "translate(" + left + "px," + top + "px)";
}
function track(x, y) {
  lastPoint = [x, y];
  showCursor(x, y);
}
ipcRenderer.on("overlay:hover", (_, x, y) => track(x, y));
window.addEventListener("DOMContentLoaded", () => {
  document.body.className = location.hash.slice(1);

  if (location.hash === "#caption") {
    const stack = document.querySelector("article");
    new ResizeObserver(() =>
      ipcRenderer.send("overlay:height", Math.max(stack.offsetHeight, 100)),
    ).observe(stack);
  }
  const surface = document.body;
  let pointer;
  const send = (phase, e) =>
    ipcRenderer.send("overlay:drag", phase, e.screenX, e.screenY);
  surface.onpointerdown = (e) => {
    if (!editing || e.button !== 0 || !e.target.matches("section")) return;
    surface.setPointerCapture(e.pointerId);
    surface.classList.add("dragging");
    pointer = e.pointerId;
    send("start", e);
  };
  surface.onpointerleave = () => {
    if (pointer === undefined) track(-1, -1);
  };
  surface.onpointermove = (e) => {
    track(e.clientX, e.clientY);
    if (e.pointerId === pointer) send("move", e);
  };
  surface.onpointerup = surface.onpointercancel = (e) => {
    if (e.pointerId !== pointer) return;
    surface.classList.remove("dragging");
    pointer = undefined;
    track(e.clientX, e.clientY);
    send("end", e);
  };
});
ipcRenderer.on("display", (_, data) => {
  document.body.style.setProperty("--card-opacity", String(data.opacity / 100));
  document.body.classList.toggle("low-opacity", data.opacity <= 60);
  editing = data.editing;
  document.body.classList.toggle("editing", editing);

  if (!editing) document.body.classList.remove("dragging");
  const article = document.querySelector("article");
  const previous = [...article.querySelectorAll("img")];
  article.replaceChildren();
  const lines =
    editing && !data.lines.length
      ? [{ name: "위치 조정", translation: "카드 가장자리를 드래그하세요" }]
      : data.lines;
  for (const {
    name,
    source,
    translation,
    photo,
    avatar: showAvatar,
    initial,
    active,
  } of lines) {
    const card = document.createElement("section");
    const content = document.createElement("div");
    content.className = "content";
    if (active) card.classList.add("speaking");
    else if (!source && !translation) card.classList.add("leaving");
    if (showAvatar) {
      const avatar = document.createElement("span");
      avatar.className = "avatar";
      avatar.textContent =
        graphemes.segment(initial.trim()).containing(0)?.segment ?? "";
      if (photo) {
        let img = previous.find(
          (node) => node.src === photo && !node.isConnected,
        );
        if (!img) {
          img = new Image();
          img.referrerPolicy = "no-referrer";
          img.alt = "";
          img.draggable = false;
          img.onerror = () => img.remove();
          img.onload = () => {
            img.hidden = false;
          };
          img.hidden = true;
          img.src = photo;
        }
        avatar.append(img);
      }
      content.append(avatar);
    }
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    for (const [tag, text] of [
      ["b", name],
      ["div", translation || source],
      ["small", translation ? source : ""],
    ]) {
      if (!text) continue;
      const node = document.createElement(tag);
      node.textContent = text;
      if (tag === "div") node.className = "translation";
      bubble.append(node);
    }
    if (bubble.childElementCount) content.append(bubble);
    card.append(content);
    article.append(card);
  }
  if (lastPoint) showCursor(...lastPoint);
});
