const { app, protocol, BrowserWindow, dialog } = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const dir = fs.mkdtempSync(
  require("node:path").join(require("node:os").tmpdir(), "pingpong-test-"),
);
app.on("quit", () => fs.rmSync(dir, { recursive: true, force: true }));
app.commandLine.appendSwitch("use-fake-device-for-media-stream");
require("electron").systemPreferences.askForMediaAccess = async () => true;
app.setPath("userData", dir);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  try {
    protocol.handle("https", ({ url }) =>
      url === "https://ping-pong.tech/test.png"
        ? new Response(
            fs.readFileSync(
              require("node:path").join(__dirname, "../tray.png"),
            ),
            { headers: { "content-type": "image/png" } },
          )
        : new Response("<!DOCTYPE html><title>PingPong test</title>", {
            headers: { "content-type": "text/html" },
          }),
    );
    dialog.showMessageBoxSync = () => 0;
    const overlay = require("../overlay.cjs");
    overlay.menu[0].click({ checked: true });
    await wait(900);
    const win = BrowserWindow.getAllWindows()[0];
    assert.ok(win);
    const result = await win.webContents.executeJavaScript(`(async()=>{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true})
      stream.getTracks().forEach(t=>t.stop())
      const ctx=new AudioContext()
      try {
        const device=(await navigator.mediaDevices.enumerateDevices()).find(d=>d.kind==="audiooutput"&&d.deviceId&&d.deviceId!=="default")
        if(device&&ctx.setSinkId)await ctx.setSinkId(device.deviceId)
        return stream.getAudioTracks().length
      } finally{await ctx.close()}
    })()`);
    assert.equal(result, 1);
    assert.equal(
      await win.webContents.executeJavaScript(
        "typeof window.pingpongDesktop?.call",
      ),
      "function",
    );
    await win.webContents.executeJavaScript(
      'window.pingpongDesktop.call(true);window.pingpongOverlay({mic:true,status:"ok",speakers:[["시연","","","https://ping-pong.tech/test.png","p1"]],lines:[["시연","Hello","안녕","https://ping-pong.tech/test.png","p1"]]})',
    );
    await wait(900);
    const panel = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().endsWith("#caption"),
    );
    assert.ok(panel?.isVisible());
    assert.match(
      await panel.webContents.executeJavaScript("document.body.innerText"),
      /안녕/,
    );
    const desktop = (script) =>
      win.webContents.executeJavaScript("window.pingpongDesktop." + script);
    const captions = () =>
      panel.webContents.executeJavaScript("document.body.innerText");
    await desktop('agentStatus("press",5000)');
    await wait(150);
    assert.match(await captions(), /말하기 키를 누른 채/);
    await desktop("agentStatus(null,0)");
    await wait(150);
    assert.doesNotMatch(await captions(), /말하기 키를 누른 채/);
    assert.match(await captions(), /안녕/);
    await desktop("toggleOverlay()");
    await wait(150);
    assert.ok(!panel.isVisible());
    await desktop("toggleOverlay()");
    await wait(150);
    assert.ok(panel.isVisible());
    const { screen } = require("electron");
    let cursor = { x: -1, y: -1 };
    const actualCursor = screen.getCursorScreenPoint;
    screen.getCursorScreenPoint = () => cursor;
    overlay.menu[2].click();
    await wait(200);
    const evaluate = (code) => panel.webContents.executeJavaScript(code);
    assert.equal(
      await evaluate("document.querySelector('button') !== null"),
      false,
    );
    assert.equal(
      await evaluate("document.querySelector('img').naturalWidth>0"),
      true,
    );
    assert.equal(
      await evaluate("document.querySelector('b').textContent"),
      "시연",
    );
    const choose = async (label) => {
      const item = overlay.menu[1].submenu.find(
        (option) => option.label === label,
      );
      assert.ok(item);
      item.click();
      await wait(80);
    };
    const visibleText = () =>
      evaluate("document.querySelector('article').innerText");
    assert.doesNotMatch(await visibleText(), /Hello/);
    await choose("전체 표시");
    assert.match(await visibleText(), /Hello/);
    await choose("번역만");
    assert.equal((await visibleText()).trim(), "안녕");
    assert.equal(await evaluate("!!document.querySelector('.avatar')"), false);
    await choose("발화자만");
    assert.doesNotMatch(await visibleText(), /Hello|안녕/);
    await choose("닉네임");
    assert.equal(await evaluate("!!document.querySelector('.bubble')"), false);
    assert.equal(
      await evaluate("!!document.querySelector('.speaking .avatar')"),
      true,
    );
    await choose("발화자 + 번역");
    const background = () =>
      evaluate(
        "getComputedStyle(document.querySelector('.bubble')).backgroundColor",
      );
    assert.equal(await background(), "rgba(18, 23, 39, 0.94)");
    const opacity = overlay.menu.find((item) => item.label === "배경 불투명도");
    for (const [percent, color] of [
      [0, "rgba(18, 23, 39, 0)"],
      [60, "rgba(18, 23, 39, 0.6)"],
      [100, "rgb(18, 23, 39)"],
      [70, "rgba(18, 23, 39, 0.7)"],
    ]) {
      opacity.submenu.find((item) => item.label === percent + "%").click();
      await wait(50);
      assert.equal(await background(), color);
      assert.equal(
        await evaluate(
          "getComputedStyle(document.querySelector('.translation')).webkitTextStrokeWidth",
        ),
        "0px",
      );
      assert.equal(
        await evaluate(
          "['section', '.avatar', '.translation'].every(s => getComputedStyle(document.querySelector(s)).opacity === '1')",
        ),
        true,
      );
      assert.deepEqual(
        opacity.submenu
          .filter((item) => item.checked)
          .map((item) => item.label),
        [percent + "%"],
      );
    }
    assert.equal(
      fs.readFileSync(
        require("node:path").join(dir, "overlay-opacity.json"),
        "utf8",
      ),
      "70",
    );
    const [x, y] = panel.getPosition();
    const drag = async (view, startX, startY, dx, dy) => {
      const input = (type, x, y) =>
        view.webContents.sendInputEvent({
          type,
          x,
          y,
          globalX: view.getBounds().x + x,
          globalY: view.getBounds().y + y,
          button: "left",
          clickCount: 1,
          modifiers: type === "mouseUp" ? [] : ["leftButtonDown"],
        });
      view.webContents.sendInputEvent({
        type: "mouseMove",
        x: startX,
        y: startY,
      });
      await wait(80);
      input("mouseDown", startX, startY);
      await wait(80);
      input("mouseMove", startX + dx, startY + dy);
      await wait(180);
      input("mouseUp", startX, startY);
      await wait(100);
    };
    assert.equal(BrowserWindow.getAllWindows().length, 2);
    assert.equal(
      await evaluate("document.querySelector('.avatar').textContent"),
      "시",
    );
    const hover = async (x, y, visible) => {
      panel.webContents.sendInputEvent({ type: "mouseMove", x, y });
      await wait(75);
      assert.equal(
        await evaluate(
          "document.getElementById('moveCursor').getClientRects().length===1",
        ),
        visible,
      );
      assert.equal(
        await evaluate(
          "getComputedStyle(document.elementFromPoint(" +
            x +
            "," +
            y +
            ")).cursor",
        ),
        visible ? "none" : "default",
      );
    };
    if (process.platform === "darwin") {
      cursor = { x: x + 3, y: y + 50 };
      await wait(120);
      assert.equal(
        await evaluate("document.getElementById('moveCursor').hidden"),
        false,
      );
      cursor = { x: x - 1, y: y + 50 };
      await wait(120);
      assert.equal(
        await evaluate("document.getElementById('moveCursor').hidden"),
        true,
      );
    }
    await hover(150, 50, false);
    const plain = await panel.webContents.capturePage();
    await hover(4, 50, true);
    const edge = await panel.webContents.capturePage();
    assert.ok(!plain.toBitmap().equals(edge.toBitmap()));
    await hover(320, 50, true);
    await hover(150, 3, true);
    await hover(150, 96, true);
    await hover(150, 50, false);
    await drag(panel, 150, 50, 30, -20);
    assert.deepEqual(panel.getPosition(), [x, y]);
    await drag(panel, 4, 50, 90, -40);
    assert.deepEqual(panel.getPosition(), [x + 90, y - 40]);

    await wait(200);
    assert.equal(
      await evaluate("!document.body.classList.contains('editing')"),
      true,
    );
    const saved = JSON.parse(
      fs.readFileSync(
        require("node:path").join(dir, "overlay-position.json"),
        "utf8",
      ),
    );
    assert.deepEqual(saved.caption, { x: x + 90, y: y - 40 });
    await wait(6300);
    assert.equal(
      await panel.webContents.executeJavaScript(
        "document.querySelector('article').childElementCount",
      ),
      0,
      "통화 상태가 멈춰도 자막은 만료돼야 한다",
    );
    await choose("발화자만");
    const talking = { speakers: [["팀원", "", "", "", "p2"]], lines: [] };
    overlay.update(talking);
    await wait(120);
    assert.ok(panel.isVisible());
    assert.match(await visibleText(), /팀원/);
    overlay.update({ speakers: [], lines: [] });
    await wait(200);
    assert.ok(panel.isVisible());
    await wait(750);
    assert.ok(!panel.isVisible());
    overlay.update(talking);
    overlay.update({ status: "reconnecting", ...talking });
    assert.ok(!panel.isVisible());
    await choose("발화자 + 번역");
    win.close();
    assert.ok(!win.isVisible());
    overlay.menu[0].click({ checked: false });
    assert.ok(!panel.isVisible());
    await win.webContents.executeJavaScript(
      "window.pingpongDesktop.call(false)",
    );
    await wait(100);
    assert.ok(panel.isDestroyed());
    overlay.menu[2].click();
    await wait(600);
    const preview = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().endsWith("#caption"),
    );
    assert.ok(preview.isVisible());
    assert.deepEqual(preview.getPosition(), [saved.caption.x, saved.caption.y]);
    await drag(preview, 4, 50, 20, -10);
    await wait(100);
    assert.ok(!preview.isVisible());
    overlay.clear();
    screen.getCursorScreenPoint = actualCursor;
    console.log("PASS desktop smoke");
    app.exit(0);
  } catch (e) {
    console.error(e);
    app.exit(1);
  }
});
require("../main.cjs");
