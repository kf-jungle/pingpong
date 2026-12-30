const test = require("node:test");
const assert = require("node:assert/strict");
const { restore, modes, rowsForDisplay } = require("./overlay-options.cjs");
const person = ["팀원", "", "", "", "a"];
const line = ["팀원", "Left", "왼쪽", "", "a"];
const speakers = new Map([
  ["a", { line: person, active: true }],
  ["b", { line: [...person.slice(0, 4), "b"], active: true }],
]);
test("사진이나 닉네임이 같은 두 발화자를 구분하고 자막은 해당 발화자와 합친다", () => {
  const rows = rowsForDisplay([line], speakers, restore());
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((row) => row.translation),
    ["왼쪽", ""],
  );
  assert.ok(rows.every((row) => row.source === "" && row.active));
});
test("번역만 선택하면 원문이 먼저 와도 표시하지 않는다", () => {
  const settings = restore({ show: modes["번역만"] });
  assert.deepEqual(
    rowsForDisplay([["팀원", "Left", "", "", "a"]], speakers, settings),
    [],
  );
  const [row] = rowsForDisplay([line], speakers, settings);
  assert.equal(row.translation, "왼쪽");
  assert.equal(row.name + row.initial + row.photo + row.source, "");
  assert.equal(row.avatar, false);
});
test("말할 때만 표시를 선택하면 발화가 끝난 뒤 자막이 남지 않는다", () => {
  assert.equal(rowsForDisplay([line], new Map(), restore()).length, 1);
  assert.deepEqual(
    rowsForDisplay(
      [line],
      new Map(),
      restore({ ...restore(), activeOnly: true }),
    ),
    [],
  );
  assert.deepEqual(
    rowsForDisplay([line], new Map(), restore({ show: modes["발화자만"] })),
    [],
  );
});
test("빈 설정과 손상된 저장값은 기본으로 복원하고 원문만 선택해도 된다", () => {
  for (const value of [null, { show: [] }, { show: ["other"] }])
    assert.deepEqual(restore(value), restore());
  const [row] = rowsForDisplay([line], speakers, restore({ show: ["source"] }));
  assert.equal(row.source, "Left");
  assert.equal(row.translation, "");
});

test("네 명이 말할 때 이전 자막이 남아 있어도 현재 발화자를 모두 표시한다", () => {
  const ids = ["a", "b", "c", "d"];
  const active = new Map(
    ids.map((id) => [id, { line: [id, "", "", "", id], active: true }]),
  );
  const lines = [
    ["a", "", "첫째", "", "a"],
    ["b", "", "이전", "", "b"],
    ["b", "", "최신", "", "b"],
  ];
  const rows = rowsForDisplay(lines, active, restore());
  assert.deepEqual(rows.map((row) => row.name), ids);
  assert.ok(rows.every((row) => row.active));
  assert.equal(rows[1].translation, "최신");
});
