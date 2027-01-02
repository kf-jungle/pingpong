const { BrowserWindow } = require("electron");
const { spawn } = require("node:child_process");
const { options } = require("./engine.cjs");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { isolated, limit, languages, validPreview } = require("./policy.cjs");

const page = pathToFileURL(join(__dirname, "lab.html")).href;
const capacity = 48000 * 30;
const limitHeader = 64 * 1024;

function preview(engine, { pcm, source, target, preset }, done) {
  if (
    !(pcm instanceof Float32Array) ||
    !pcm.length ||
    pcm.length > capacity ||
    !["precise", "bandit", "bandit80", "bandit40", "dpdf"].includes(preset) ||
    !languages(source, target)
  )
    throw new Error("INPUT");
  const child = spawn(
    engine.file,
    [...engine.args, preset, source, target],
    options(),
  );
  let bytes = 0;
  let finished = false;
  const chunks = [];
  const timer = setTimeout(() => finish(null), 120000);
  function finish(output) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    child.stdin.destroy();
    child.stdout.destroy();
    child.kill("SIGKILL");
    chunks.length = 0;
    done(output);
  }
  for (const s of [child, child.stdin, child.stdout])
    s.on("error", () => finish(null));
  child.stdout.on("data", (chunk) => {
    if (finished) return;
    bytes += chunk.length;
    if (bytes > pcm.byteLength + limitHeader + 4) return finish(null);
    chunks.push(chunk);
  });
  child.on("close", (code) => {
    if (finished) return;
    if (code !== 0 || bytes < 4) return finish(null);
    const data = Buffer.concat(chunks);
    const offset = 4 + data.readUInt32LE(0);
    if (offset > limitHeader + 4 || bytes - offset !== pcm.byteLength)
      return finish(null);
    try {
      const info = JSON.parse(data.toString("ascii", 4, offset));
      if (!validPreview(info, pcm.length, preset)) return finish(null);
      const dialogue = new Float32Array(
        data.buffer.slice(data.byteOffset + offset, data.byteOffset + bytes),
      );
      finish({ info, dialogue });
    } catch {
      finish(null);
    }
  });
  child.stdin.end(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  return () => finish(null);
}

function openLab(parent, engine) {
  const win = new BrowserWindow({
    parent,
    modal: true,
    show: false,
    autoHideMenuBar: true,
    width: 570,
    height: 730,
    minWidth: 390,
    minHeight: 540,
    title: "PingPong · 게임 혼합음 실험",
    webPreferences: { ...isolated(), preload: join(__dirname, "preload.cjs") },
  });
  const web = win.webContents;
  limit(web, () => false);
  const trusted = (e) =>
    !win.isDestroyed() &&
    e.sender === web &&
    e.senderFrame === web.mainFrame &&
    e.senderFrame?.url === page;
  let cancel;
  web.ipc.handle("lab:preview", (e, request) => {
    if (!trusted(e) || cancel) return null;
    return new Promise((resolve) => {
      cancel = preview(engine, request, (result) => {
        cancel = undefined;
        resolve(result);
      });
    });
  });
  web.ipc.on("lab:cancel", (e) => {
    if (trusted(e)) cancel?.();
  });
  win.once("closed", () => cancel?.());
  win.once("ready-to-show", () => {
    if (!win.isDestroyed()) win.show();
  });
  web.on("did-start-navigation", () => cancel?.());
  web.once("render-process-gone", () => win.destroy());
  win.once("unresponsive", () => {
    if (!win.isDestroyed()) win.destroy();
  });
  void win.loadURL(page).catch(() => win.destroy());
  return win;
}
module.exports = { openLab, preview };
