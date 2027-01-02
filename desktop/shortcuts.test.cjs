const test = require("node:test");
const assert = require("node:assert/strict");
const { bindings } = require("./shortcuts.cjs");
const base = {
  agent: "F7",
  listen: "F10",
  translate: "F9",
  mic: "",
  overlay: "",
};
function setup(available) {
  const registered = new Map();
  const events = [];
  const api = {
    register(k, fn) {
      if (k === "F6") return false;
      registered.set(k, fn);
      return true;
    },
    unregister(k) {
      registered.delete(k);
    },
  };
  const keys = bindings(
    api,
    (id, k) => events.push([id, k]),
    () => false,
    available,
  );
  return { registered, keys, events };
}
test("게임 키가 점유되거나 중복되면 기존 키를 유지하고 임시 등록을 모두 해제한다", () => {
  const { keys, registered } = setup();
  assert.deepEqual(keys.apply(base, false, true), []);
  assert.equal(registered.size, 0);
  assert.deepEqual(keys.apply(base, true, false), []);
  for (const mic of [
    "F6",
    "F7",
    "CommandOrControl+F",
    "CommandOrControl+Q",
    "CommandOrControl+H",
    "Alt+D",
    "A",
    "F11",
    "Meta+Q",
  ]) {
    assert.ok(keys.apply({ ...base, mic }, true, true).length);
    assert.deepEqual([...registered.keys()], ["F7", "F10", "F9"]);
  }
  keys.clear();
  assert.equal(registered.size, 0);
});
test("복원 시 가능한 키만 쓰고 반복 알림은 한 번 처리하며 교체한 키를 해제한다", async () => {
  const { keys, registered, events } = setup();
  assert.deepEqual(keys.apply({ ...base, mic: "F6" }, true, false), ["mic"]);
  try {
    registered.get("F7")();
    registered.get("F7")();
    assert.deepEqual(events, [["agent", "F7"]]);
    await new Promise((resolve) => setTimeout(resolve, 60));
    registered.get("F7")();
    assert.equal(events.length, 2);
    assert.deepEqual(keys.apply({ ...base, agent: "F8" }, true, true), []);
    assert.ok(!registered.has("F7") && registered.has("F8"));
  } finally {
    keys.clear();
  }
});
test("시작할 때 등록하지 못한 키가 있어도 다른 키를 먼저 변경할 수 있다", () => {
  const { keys, registered } = setup();
  try {
    const invalid = { ...base, mic: "F6" };
    assert.deepEqual(keys.apply(invalid, true, false), ["mic"]);
    assert.deepEqual(
      keys.apply({ ...invalid, agent: "F8" }, true, "agent"),
      [],
    );
    assert.ok(registered.has("F8") && !registered.has("F7"));
    assert.deepEqual(keys.apply({ ...base, agent: "F6" }, true, "agent"), [
      "agent",
    ]);
    assert.ok(registered.has("F8"));
  } finally {
    keys.clear();
  }
});

test("다른 앱이 독점한 키는 등록 전에 거절하고 점유 해제 뒤 복구한다", () => {
  let occupied = true;
  const { keys, registered } = setup((key) => !(occupied && key === "F8"));
  const next = { ...base, agent: "F8" };
  try {
    assert.deepEqual(keys.apply(base, true, false), []);
    assert.deepEqual(keys.apply(next, true, "agent"), ["agent"]);
    assert.ok(registered.has("F7") && !registered.has("F8"));
    keys.clear();
    assert.deepEqual(keys.apply(next, true, false), ["agent"]);
    assert.ok(registered.has("F9") && registered.has("F10"));
    occupied = false;
    assert.deepEqual(keys.apply(next, true, false), []);
    assert.ok(registered.has("F8"));
  } finally {
    keys.clear();
  }
});
