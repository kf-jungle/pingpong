const fields = {
  avatar: "프로필 사진",
  name: "닉네임",
  source: "원문",
  translation: "번역문",
};
const modes = {
  발화자만: ["avatar", "name"],
  번역만: ["translation"],
  "발화자 + 번역": ["avatar", "name", "translation"],
  "전체 표시": Object.keys(fields),
};
const defaults = { show: modes["발화자 + 번역"], activeOnly: false };
function restore(value) {
  const show = Object.keys(fields).filter(
    (key) => Array.isArray(value?.show) && value.show.includes(key),
  );
  return show.length
    ? { show, activeOnly: value.activeOnly === true }
    : defaults;
}

function rowsForDisplay(lines, speakers, options) {
  const has = (key) => options.show.includes(key);
  const identify = has("avatar") || has("name");
  const rows = [];
  const matched = new Set();
  function add(person, source, translation, active) {
    const [name, , , photo] = person;
    rows.push({
      name: has("name") ? name : "",
      avatar: has("avatar"),
      initial: has("avatar") ? name : "",
      photo: has("avatar") ? photo : "",
      source,
      translation,
      active,
    });
  }
  // 같은 화자의 자막이 여러 개면 최신 자막 하나에만 발화 표시를 붙인다.
  for (const line of lines.slice().reverse()) {
    const [, original, translated, , id] = line;
    const source = has("source") ? original : "";
    const translation = has("translation") ? translated : "";
    if (!source && !translation) continue;
    const speaker = speakers.get(id);
    if (options.activeOnly && !speaker) continue;
    add(line, source, translation, !!speaker?.active && !matched.has(id));
    matched.add(id);
  }
  rows.reverse();
  if (identify)
    for (const [id, speaker] of speakers) {
      if (!matched.has(id)) add(speaker.line, "", "", speaker.active);
    }
  // 네 칸이 차면 현재 발화자보다 오래된 비활성 자막을 먼저 뺀다.
  while (rows.length > 4) {
    const inactive = rows.findIndex((row) => !row.active);
    rows.splice(Math.max(0, inactive), 1);
  }
  return rows;
}
module.exports = { fields, modes, restore, rowsForDisplay };
