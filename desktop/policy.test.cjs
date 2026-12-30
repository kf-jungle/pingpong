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
