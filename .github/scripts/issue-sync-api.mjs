import { sync } from './issue-sync.mjs';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + ' 설정 필요');
  return value;
}

function client(base, authorization) {
  return async (path, method = 'GET', body) => {
    const res = await fetch(base + path, {
      method,
      headers: { Authorization: authorization, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
    });
    // 공개 작업 로그에 요청·응답 본문이나 인증 정보를 남기지 않는다.
    if (!res.ok) throw new Error(method + ' ' + path.split('?')[0] + ' HTTP ' + res.status);
    return res.status === 204 ? null : res.json();
  };
}

export function clients() {
  const gh = client('https://api.github.com/repos/kf-jungle/pingpong/issues', 'Bearer ' + required('GH_TOKEN'));
  const auth = Buffer.from(required('JIRA_EMAIL') + ':' + required('JIRA_API_TOKEN')).toString('base64');
  const jira = client('https://api.atlassian.com/ex/jira/' + encodeURIComponent(required('JIRA_CLOUD_ID')) +
    '/rest/api/2', 'Basic ' + auth);
  const fields = ['labels', 'status', 'issuetype'];
  return {
    async githubIssues() {
      const all = [];
      for (let page = 1; ; page++) {
        const rows = await gh('?state=all&sort=created&direction=asc&per_page=100&page=' + page);
        all.push(...rows);
        if (rows.length < 100) return all;
      }
    },
    async jiraIssues() {
      const all = [];
      let nextPageToken;
      do {
        const page = await jira('/search/jql', 'POST', {
          jql: 'project = PP ORDER BY key ASC', fields, nextPageToken, maxResults: 100,
        });
        all.push(...page.issues);
        nextPageToken = page.nextPageToken;
      } while (nextPageToken);
      return all;
    },
    githubIssue: n => gh('/' + n),
    jiraIssue: key => jira('/issue/' + key + '?fields=' + [...fields, 'summary', 'description'].join(',')),
    newGithub: data => gh('', 'POST', data),
    tagGithub: (n, title) => gh('/' + n, 'PATCH', { title }),
    newJira: data => jira('/issue', 'POST', { fields: data }),
    tagJira: (key, label) => jira('/issue/' + key, 'PUT', { update: { labels: [{ add: label }] } }),
  };
}

export async function run() {
  const changes = await sync(clients());
  console.log('새 연결 ' + changes.length + '건', ...changes);
}
