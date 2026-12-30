import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 필드표를 테스트에서도 읽어 명세와 별개의 필드 목록을 관리하지 않는다.
// 실제 서버의 입력 검사가 아니라 저장소 예시의 누락·오타를 잡기 위한 검사다.
const tables = new Map();
const header = '| 필드 | JSON 타입 | 키 | 값을 만드는 쪽 | 받는 쪽의 처리 |';

for (const page of ['README', 'room', 'chat', 'channel', 'commands']) {
  const source = new URL('../api/general/' + page + '.md', import.meta.url);
  const text = readFileSync(source, 'utf8').replaceAll('\r\n', '\n');
  for (const [, id, section] of text.matchAll(/<a id="([^"]+)"><\/a>([\s\S]*?)(?=<a id="|$)/g)) {
    if (!section.includes(header)) continue;
    const key = page + '.' + id;
    assert.ok(!tables.has(key), key);
    const rows = section.split(header)[1].trim().split('\n\n')[0].split('\n').slice(1);
    const fields = new Map();
    for (const row of rows) {
      const cells = row
        .split('|')
        .slice(1, -1)
        .map((s) => s.trim());
      assert.equal(cells.length, 5, row);
      const [field, type, presence, origin, rule] = cells;
      assert.match(field, /^`[a-z][a-z0-9_]*`$/, row);
      assert.ok(origin && rule && type, row);
      assert.ok(['필수', '선택', '조건'].includes(presence), row);
      const name = field.slice(1, -1);
      assert.ok(!fields.has(name), row);
      // 상대 링크를 같은 문서 또는 다른 문서의 하위 객체 이름으로 바꾼다.
      const normalized = type.replace(
        /\[[^\]]+\]\((?:(\w+)\.md)?#([-\w]+)\)/,
        (_, file, ref) => (file || page) + '.' + ref
      );
      fields.set(name, { type: normalized, presence });
    }
    assert.ok(fields.size, key);
    tables.set(key, fields);
  }
}

function checkType(type, value, path) {
  if (type.endsWith(' 또는 null')) {
    if (value === null) return;
    type = type.split(' ')[0];
  }
  if (type.endsWith('[]')) {
    assert.ok(Array.isArray(value), path + ' 배열 필요');
    value.forEach((v, i) => checkType(type.slice(0, -2), v, path + '[' + i + ']'));
  } else if (type === 'integer') {
    assert.ok(Number.isSafeInteger(value), path + ' 정수 필요');
  } else if (type === 'object') {
    assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value), path + ' 객체 필요');
  } else if (type === 'string' || type === 'boolean') {
    assert.equal(typeof value, type, path);
  } else {
    checkFields(type, value, path);
  }
}

// 한 본문을 구성하는 공통 필드와 추가 필드는 +로 합친다.
// 조건부 키 및 허용 값은 해당 동작의 테스트에서 별도로 확인한다.
export function checkFields(group, data, path = group) {
  checkType('object', data, path);
  const fields = new Map();
  for (const name of group.split('+')) {
    assert.ok(tables.has(name), '없는 필드표 ' + name);
    for (const [field, rule] of tables.get(name)) {
      assert.ok(!fields.has(field), path + ' 중복 필드 ' + field);
      fields.set(field, rule);
    }
  }
  for (const field of Object.keys(data)) assert.ok(fields.has(field), path + ' 명세에 없는 키 ' + field);
  for (const [field, { type, presence }] of fields) {
    const key = path + '.' + field;
    if (Object.hasOwn(data, field)) checkType(type, data[field], key);
    else assert.notEqual(presence, '필수', key + ' 누락');
  }
}
