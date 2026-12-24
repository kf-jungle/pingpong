// 신규 등록만 한다. 일정, 담당자, 상태 및 등록 후의 본문은 건드리지 않는다.
const project = 'PP';
const repo = 'kf-jungle/pingpong';
const task = '10102';
const bug = '10101';
const team = new Set([144293475, 182758205, 186783025, 276463031]);
const jiraKey = /^PP-\d+$/;
const managed = /^\[(PP-\d+)\](?: |$)/;
const marker = /<!-- pingpong:jira:(PP-\d+) -->/;

function trustedAuthor(issue) {
  const trusted = team.has(issue.user.id) &&
    ['MEMBER', 'OWNER', 'COLLABORATOR'].includes(issue.author_association);
  const bot = issue.user.type === 'Bot' && (issue.user.login === 'github-actions[bot]' ||
    issue.labels.some(l => l.name === 'jira-sync'));
  return trusted || bot;
}

function publishable(issue) {
  const { labels, issuetype, status } = issue.fields;
  return jiraKey.test(issue.key) && labels.includes('github-sync') &&
    !labels.some(l => l.startsWith('github-issue-')) &&
    [task, bug, '10100'].includes(String(issuetype.id)) && status.statusCategory.key !== 'done';
}

export async function sync(api) {
  const github = await api.githubIssues();
  const jira = await api.jiraIssues();
  const issues = new Map(github.filter(i => !i.pull_request).map(i => [i.number, i]));
  const pairs = new Map();
  const keys = new Map();
  const changes = [];
  const tooLong = [];

  function pair(n, key) {
    if ((pairs.has(n) && pairs.get(n) !== key) || (keys.has(key) && keys.get(key) !== n)) {
      throw new Error('이슈 연결이 중복되었습니다. 번호를 확인하세요.');
    }
    pairs.set(n, key);
    keys.set(key, n);
  }

  // 한쪽만 성공한 뒤 재실행해도 이미 만든 이슈를 찾아 연결한다.
  for (const item of jira) {
    if (!jiraKey.test(item.key)) continue;
    for (const label of item.fields.labels) {
      const m = /^github-issue-(\d+)$/.exec(label);
      if (m) pair(Number(m[1]), item.key);
    }
  }
  for (const issue of issues.values()) {
    if (!trustedAuthor(issue)) continue;
    const key = marker.exec(issue.body || '')?.[1];
    if (key && managed.exec(issue.title)?.[1] === key) pair(issue.number, key);
  }

  for (const item of jira.filter(publishable)) {
    // 공개 직전 다시 읽어 라벨을 취소한 업무와 내부 전용 필드의 송출을 막는다.
    const fresh = await api.jiraIssue(item.key);
    if (fresh.key !== item.key || !publishable(fresh)) continue;
    let n = keys.get(item.key);
    if (!n) {
      const { summary, description } = fresh.fields;
      if ((description || '').length > 65000) {
        tooLong.push(item.key);
        continue;
      }
      const result = await api.newGithub({
        title: '[' + item.key + '] ' + summary,
        body: (description || '') + '\n\n<!-- pingpong:jira:' + item.key + ' -->',
        labels: [String(fresh.fields.issuetype.id) === bug ? 'bug' : 'enhancement'],
      });
      n = result.number;
      if (!Number.isSafeInteger(n)) throw new Error('GitHub 번호 확인 실패');
      pair(n, item.key);
      changes.push(item.key + ' -> #' + n);
    }
    await api.tagJira(item.key, 'github-issue-' + n);
  }

  for (const issue of issues.values()) {
    if (issue.state !== 'open' || !trustedAuthor(issue) ||
      managed.test(issue.title) || marker.test(issue.body || '')) continue;
    let key = pairs.get(issue.number);
    if (!key) {
      const isBug = issue.labels.some(l => l.name === 'bug') || issue.title.startsWith('[버그]');
      const description = 'https://github.com/' + repo + '/issues/' + issue.number + '\n\n' + (issue.body || '');
      if (issue.title.length > 255 || description.length > 32767) {
        tooLong.push('#' + issue.number);
        continue;
      }
      // 생성 요청에 원본 번호를 포함해 다음 실행에서 역방향 재등록을 방지한다.
      const created = await api.newJira({
        project: { key: project }, issuetype: { id: isBug ? bug : task },
        summary: issue.title, description, labels: ['github-issue-' + issue.number],
      });
      if (!jiraKey.test(created.key)) throw new Error('Jira 키 확인 실패');
      key = created.key;
      pair(issue.number, key);
      changes.push('#' + issue.number + ' -> ' + key);
    }
    const current = await api.githubIssue(issue.number);
    if (current.state === 'open' && !managed.test(current.title)) {
      await api.tagGithub(issue.number, '[' + key + '] ' + current.title);
    }
  }
  if (tooLong.length) throw new Error('길이 제한 초과: ' + tooLong.join(', '));
  return changes;
}
