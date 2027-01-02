const { test } = require("node:test");
const assert = require("node:assert/strict");
const { trusted, microphone, home } = require("./policy.cjs");
test("배포 주소의 메인 창만 마이크를 요청한다", () => {
  const req = {
    requestingUrl: home + "/rooms/current",
    isMainFrame: true,
    mediaTypes: ["audio"],
  };
  assert.ok(microphone("media", req));
  for (const url of [
    home + ".example",
    home + "@evil.test",
    "file:///tmp",
    "http://ping-pong.tech",
    "blob:" + home + "/1",
  ])
    assert.equal(trusted(url), false);
  for (const change of [
    { mediaTypes: ["audio", "video"] },
    { isMainFrame: false },
    { requestingUrl: "about:blank" },
  ])
    assert.ok(!microphone("media", { ...req, ...change }));
  assert.ok(!microphone("display-capture", req));
});

test("알림 요청은 배포 주소의 메인 프레임으로 제한한다", () => {
  const { notifications } = require("./policy.cjs");
  const req = { requestingUrl: home + "/screens/home", isMainFrame: true };
  assert.ok(notifications("notifications", req));
  assert.ok(!notifications("notifications", { ...req, isMainFrame: false }));
  assert.ok(!notifications("notifications", { ...req, requestingUrl: home + ".example" }));
  assert.ok(!notifications("media", req));
});
