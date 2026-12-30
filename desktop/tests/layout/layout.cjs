const {
  app,
  Menu,
  Tray,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeImage,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const dir = path.join(app.getPath("appData"), "PingPongLayoutPreview");
fs.mkdirSync(dir, { recursive: true });
app.setPath("userData", dir);
let tray;
app.whenReady().then(() => {
  const overlay = require(path.join(__dirname, "../../overlay.cjs"));
  const lines = [
    [
      "Alex",
      "I'll flank left, cover me from the rock",
      "내가 왼쪽으로 돌게, 바위에서 엄호해 줘",
    ],
    ["지우", "Two behind the tree.", "나무 뒤에 두 명 있어요."],
    ["하늘", "Moving now.", "지금 이동할게요."],
  ];
  let count = 1;
  const draw = () => {
    const rows = lines.map(([name, source, translation, photo], i) => [
      name,
      source,
      translation,
      photo || "",
      String(i + 1),
    ]);
    const speakers = rows
      .slice(0, count === 3 ? 3 : 1)
      .map(([name, , , photo, id]) => [name, "", "", photo, id]);
    if (count === 3) speakers.push(["민준", "", "", "", "4"]);
    overlay.update({
      mic: true,
      status: "ok",
      speakers,
      lines: rows.slice(0, count),
    });
  };
  let editor;
  function edit() {
    if (editor && !editor.isDestroyed()) {
      editor.show();
      editor.focus();
      return;
    }
    editor = new BrowserWindow({
      width: 375,
      height: 346,
      resizable: false,
      title: "PingPong",
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload: path.join(__dirname, "profile.cjs"),
      },
    });
    editor.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    editor.webContents.on("will-navigate", (e) => e.preventDefault());
    editor.loadFile(path.join(__dirname, "profile.html"));
  }
  ipcMain.on("profile", async (e, action, value) => {
    if (
      !editor ||
      editor.isDestroyed() ||
      e.sender !== editor.webContents ||
      e.senderFrame !== editor.webContents.mainFrame
    )
      return;
    if (action === "name") lines[0][0] = value.trim().slice(0, 30) || "Alex";
    if (action === "remove") lines[0][3] = "";
    if (action === "select") {
      const result = await dialog.showOpenDialog(editor, {
        properties: ["openFile"],
        filters: [{ name: "사진", extensions: ["jpg", "jpeg", "png", "webp"] }],
      });
      if (
        result.canceled ||
        editor.isDestroyed() ||
        e.sender !== editor.webContents
      )
        return;
      const photo = nativeImage.createFromPath(result.filePaths[0]);
      if (photo.isEmpty()) {
        dialog.showErrorBox(
          "사진을 열 수 없습니다",
          "PNG 또는 JPEG 파일을 선택해 주세요.",
        );
        return;
      }
      const size = photo.getSize();
      lines[0][3] = photo
        .resize(size.width >= size.height ? { width: 192 } : { height: 192 })
        .toDataURL();
    }
    editor.webContents.send("current", lines[0][0], lines[0][3]);
    draw();
  });
  const icon = nativeImage
    .createFromPath(path.join(__dirname, "../../tray.png"))
    .resize({ width: 18, height: 18 });
  tray = new Tray(icon);
  if (process.platform === "darwin") tray.setTitle("레이아웃");
  const refresh = () =>
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "프사와 닉네임 미리보기", click: edit },
        ...overlay.menu.slice(1),
        ...[
          [1, "자막 1개"],
          [3, "4인 · 자막 3개"],
          [0, "발화 중 · 자막 없음"],
        ].map(([n, label]) => ({
          label,
          type: "radio",
          checked: n === count,
          click() {
            count = n;
            draw();
          },
        })),
        { type: "separator" },
        { label: "테스트 종료", click: () => app.quit() },
      ]),
    );
  overlay.onMenuChanged(refresh);
  refresh();
  overlay.menu[0].click({ checked: true });
  draw();
  overlay.startPreview();
  setInterval(draw, 4000);
});
