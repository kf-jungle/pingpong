const { randomUUID } = require("node:crypto");

const DISCORD = "https://discord.com";

function discord(url) {
  try {
    const target = new URL(url);
    return (
      target.protocol === "https:" &&
      target.origin === DISCORD &&
      !target.username &&
      !target.password
    );
  } catch {
    return false;
  }
}

function channel(url) {
  return (
    discord(url) &&
    /^\/channels\/(@me|\d{15,22})\/\d{15,22}\/?$/.test(new URL(url).pathname)
  );
}

function languages(source, target) {
  const ids = ["en", "zh", "ko"];
  return ids.includes(source) && ids.includes(target) && source !== target;
}

function allowed(options) {
  return (
    options?.consent === true &&
    options.app === "discord" &&
    languages(options.source, options.target)
  );
}

function isolated() {
  return {
    partition: "solo-" + randomUUID(),
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    backgroundThrottling: false,
    devTools: false,
    spellcheck: false,
  };
}

function tabRequest(permission, details, selected) {
  return (
    permission === "display-capture" &&
    details?.isMainFrame === true &&
    details.securityOrigin === "file:///" &&
    channel(selected) &&
    details.requestingUrl === selected &&
    details.mediaTypes?.length === 1 &&
    details.mediaTypes[0] === "audio"
  );
}

function limit(web, accepts, permit = () => false) {
  web.setWindowOpenHandler(() => ({ action: "deny" }));
  web.session.setPermissionCheckHandler(() => false);
  web.session.setPermissionRequestHandler((wc, permission, done, details) =>
    done(wc === web && permit(permission, details)),
  );
  web.session.setDisplayMediaRequestHandler((_request, done) => done(null));
  web.session.on("will-download", (event) => event.preventDefault());
  const session = web.session;
  web.once("destroyed", () => {
    // 이 창에만 부여한 비영속 세션이다. 재시작 시 이전 로그인·권한을 물려주지 않는다.
    session.setPermissionRequestHandler((_wc, _permission, done) =>
      done(false),
    );
    void Promise.allSettled([
      session.closeAllConnections(),
      session.clearAuthCache(),
      session.clearData(),
    ]).then((results) => {
      if (results.some((result) => result.status === "rejected"))
        console.warn("SOLO_SESSION_CLEAR");
    });
  });
  web.on("will-attach-webview", (event) => event.preventDefault());
  for (const name of ["will-navigate", "will-redirect"]) {
    web.on(name, (event, url) => {
      if (!accepts(url)) event.preventDefault();
    });
  }
}

function validPreview(info, samples, preset) {
  if (
    !Array.isArray(info?.lines) ||
    info.lines.length > 128 ||
    !Number.isSafeInteger(info.skipped) ||
    info.skipped < 0 ||
    info.skipped > 128
  )
    return false;
  const ms = { dpdf: 10, bandit40: 40, bandit80: 80 }[preset];
  if (ms) {
    const { blocks, p50_ms, p95_ms, max_ms } = info;
    if (
      blocks !== Math.ceil(samples / (48 * ms)) ||
      ![p50_ms, p95_ms, max_ms].every(Number.isSafeInteger) ||
      p50_ms < ms ||
      p95_ms < p50_ms ||
      max_ms < p95_ms ||
      max_ms > 120000
    )
      return false;
  } else if (
    info.p50_ms !== undefined ||
    info.p95_ms !== undefined ||
    info.max_ms !== undefined ||
    info.blocks !== undefined
  )
    return false;
  let previous = 0;
  for (const item of info.lines) {
    if (
      !Number.isSafeInteger(item?.end_ms) ||
      item.end_ms <= previous ||
      item.end_ms > samples / 48 ||
      typeof item.text !== "string" ||
      !item.text.trim() ||
      item.text.length > 180
    )
      return false;
    previous = item.end_ms;
  }
  return true;
}

module.exports = {
  DISCORD,
  discord,
  channel,
  allowed,
  languages,
  isolated,
  limit,
  tabRequest,
  validPreview,
};
