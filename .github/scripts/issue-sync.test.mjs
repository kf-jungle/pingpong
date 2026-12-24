import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sync } from './issue-sync.mjs';
import { clients } from './issue-sync-api.mjs';

const teamUser = { id: 276463031, type: 'User' };
function source(number, options = {}) {
  return { number, title: '샘플', state: 'open', user: teamUser, author_association: 'MEMBER',
    labels: [], body: '본문', ...options };
}
function task(n, labels = ['github-sync']) {
  return { key: 'PP-' + n, fields: { issuetype: { id: '10102' }, summary: '테스트',
    status: { statusCategory: { key: 'new' } }, description: '내용', labels } };
}
function fixture(gh, jira) {
  return {
    githubIssues: async () => [...gh],
    githubIssue: async n => gh.find(i => i.number === n),
    jiraIssues: async () => [...jira],
    jiraIssue: async key => jira.find(i => i.key === key),
    newGithub: async data => {
      const item = source(gh.length + 1, data);
      gh.push(item);
      return item;
    },
    newJira: async data => {
      const item = task(jira.length + 1);
      Object.assign(item.fields, data);
      jira.push(item);
      return item;
    },
    tagGithub: async (n, title) => { gh.find(i => i.number === n).title = title; },
    tagJira: async (k, l) => { jira.find(i => i.key === k).fields.labels.push(l); },
  };
}

test('양쪽에서 동시에 만든 같은 제목의 작업도 각각 한 번만 등록한다', async () => {
  const gh = [source(1, { title: '테스트', labels: [{ name: 'bug' }] })];
  const jira = [task(1)];
  const api = fixture(gh, jira);
  assert.deepEqual(await sync(api), ['PP-1 -> #2', '#1 -> PP-2']);
  assert.equal(gh[0].title, '[PP-2] 테스트');
  assert.equal(jira[1].fields.issuetype.id, '10101');
  assert.deepEqual(jira[0].fields.labels, ['github-sync', 'github-issue-2']);
  assert.deepEqual(await sync(api), []);
});

test('외부인, 종료된 이슈, PR, 미승인 업무와 에픽은 제외한다', async () => {
  const gh = [source(1, { user: { id: 0 } }), source(2, { state: 'closed' }),
    source(3, { pull_request: {} }), source(4, { author_association: 'NONE' })];
  const jira = [task(1, []), task(2), task(3)];
  jira[1].fields.issuetype.id = '10099';
  jira[2].fields.status.statusCategory.key = 'done';
  assert.deepEqual(await sync(fixture(gh, jira)), []);
});

test('공개 직전 라벨 취소를 반영하고 담당자, 댓글, 기한은 보내지 않는다', async () => {
  const jira = [task(1), task(2)];
  const gh = [];
  Object.assign(jira[1].fields, { assignee: '내부', comment: '내부', duedate: '내부' });
  const api = fixture(gh, jira);
  api.jiraIssue = async key => key === 'PP-1' ? task(1, []) : jira[1];
  assert.deepEqual(await sync(api), ['PP-2 -> #1']);
  assert.ok(!JSON.stringify(gh).includes('내부'));
});

test('GitHub 생성 후 Jira 표시 실패 시 이미 닫힌 이슈도 재등록하지 않는다', async () => {
  const jira = [task(1)];
  const gh = [];
  const api = fixture(gh, jira);
  const fail = async () => { throw new Error('중단'); };
  await assert.rejects(sync({ ...api, tagJira: fail }), /중단/);
  gh[0].state = 'closed';
  assert.deepEqual(await sync(api), []);
  assert.equal(gh.length, 1);
  assert.ok(jira[0].fields.labels.includes('github-issue-1'));
});

test('Jira 생성 후 GitHub 키 추가에 실패하면 제목만 복구한다', async () => {
  const gh = [source(1)];
  const jira = [];
  const api = fixture(gh, jira);
  await assert.rejects(sync({ ...api, tagGithub: async () => { throw new Error('중단'); } }), /중단/);
  assert.deepEqual(await sync(api), []);
  assert.equal(jira.length, 1);
  assert.equal(jira[0].fields.issuetype.id, '10102');
  assert.equal(gh[0].title, '[PP-1] 샘플');
});

test('이미 연결된 이슈와 기존 테스트 기록은 건드리지 않는다', async () => {
  const gh = [source(1, { title: '[PP-2] 예전 기록' })];
  const jira = [task(2, ['github-issue-1', 'github-sync'])];
  assert.deepEqual(await sync(fixture(gh, jira)), []);
  jira.push(task(3, ['github-issue-1']));
  await assert.rejects(sync(fixture(gh, jira)), /중복/);
});

test('길이 제한을 넘는 이슈가 있어도 나머지를 등록하고 오류를 알린다', async () => {
  const gh = [source(1, { body: 'a'.repeat(33000) }), source(2)];
  const jira = [];
  await assert.rejects(sync(fixture(gh, jira)), /길이 제한 초과: #1/);
  assert.equal(jira.length, 1);
  assert.equal(gh[1].title, '[PP-1] 샘플');
});

test('두 API의 다음 페이지도 읽으며 오류 본문은 출력하지 않는다', async t => {
  for (const name of ['GH_TOKEN', 'JIRA_API_TOKEN', 'JIRA_EMAIL', 'JIRA_CLOUD_ID']) {
    const prev = process.env[name];
    process.env[name] = 'sample';
    t.after(() => { if (prev === undefined) delete process.env[name]; else process.env[name] = prev; });
  }
  const api = clients();
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(url);
    if (url.includes('/search/jql')) {
      assert.equal(opts.method, 'POST');
      assert.equal(opts.headers.Authorization.startsWith('Basic '), true);
      return Response.json(JSON.parse(opts.body).nextPageToken ?
        { issues: [task(2)] } : { issues: [task(1)], nextPageToken: 'second' });
    }
    if (url.endsWith('/1')) return new Response('비공개', { status: 403 });
    assert.equal(opts.headers.Authorization, 'Bearer sample');
    return Response.json(url.endsWith('page=1') ? Array(100).fill(source(1)) : [source(101)]);
  });
  assert.equal((await api.githubIssues()).length, 101);
  assert.equal((await api.jiraIssues()).length, 2);
  assert.equal(calls.length, 4);
  await assert.rejects(api.githubIssue(1), { message: 'GET /1 HTTP 403' });
});
