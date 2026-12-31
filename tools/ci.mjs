#!/usr/bin/env node
/**
 * Used by .github/workflows/check.yml. It runs from the main branch, never from the pull request.
 *   node tools/ci.mjs find      finds the pull request and marks its check as running
 *   node tools/ci.mjs browser   opens the add-on in Chrome and looks for script errors
 *   node tools/ci.mjs report    checks the rules and writes the result into the pull request
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkPullRequest, framePage } from './check.mjs';

const { HEAD_SHA: head, HEAD_OWNER, HEAD_BRANCH, CHECK_ID, AUTHOR: author, PR_NUMBER: number, GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token } = process.env;
const base = 'HEAD'; // The main branch: the workflow has nothing else checked out.
const MARK = '<!-- add-on check -->';

async function github(method, url, body) {
  const res = await fetch(`https://api.github.com/repos/${repo}/${url}`, {
    method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }, body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status}`);
  return res.json();
}

const output = (name, value) => process.env.GITHUB_OUTPUT && fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);

if (process.argv[2] === 'find') {
  const open = await github('GET', `pulls?state=open&base=main&per_page=100&head=${encodeURIComponent(`${HEAD_OWNER}:${HEAD_BRANCH}`)}`);
  const pull = open.find((item) => item.head.sha === head);
  if (!pull) { console.log('There is no open pull request with this commit.'); process.exit(0); }
  // The site looks for this external_id. A workflow inside a pull request cannot set it.
  const check = await github('POST', 'check-runs', { name: 'check', head_sha: head, status: 'in_progress', external_id: 'add-on' });
  output('number', pull.number);
  output('author', pull.user.login);
  output('check', check.id);
} else if (process.argv[2] === 'browser') {
  // Ownership is decided in the report; here only the add-on itself matters.
  const { addon } = checkPullRequest({ base, head, author, trusted: true });
  const page = addon && framePage(addon);
  if (!page) { output('errors', '[]'); console.log('Nothing to open.'); process.exit(0); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'add-on-'));
  fs.writeFileSync(path.join(dir, 'page.html'), page);
  const chrome = process.env.CHROME || 'google-chrome';
  const run = spawnSync(chrome, ['--headless=new', '--disable-gpu', '--enable-logging=stderr', `--user-data-dir=${dir}/profile`, '--window-size=480,600', '--virtual-time-budget=5000', `--screenshot=${dir}/shot.png`, `file://${dir}/page.html`], { encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' });
  if (run.error?.code !== 'ETIMEDOUT' && run.error) throw run.error;
  const errors = [...String(run.stderr).matchAll(/CONSOLE[:(].*?"(Uncaught[^\n"]{0,300}|Refused to[^\n"]{0,300}|[^"\n]{0,200}violates the following Content Security Policy[^\n]{0,200})/g)].map((match) => match[1]);
  if (run.error) errors.push('The add-on did not finish loading in 60 seconds.');
  output('errors', JSON.stringify([...new Set(errors)].slice(0, 5)));
  console.log(errors.length ? errors.join('\n') : 'No script errors.');
} else {
  const access = await github('GET', `collaborators/${encodeURIComponent(author)}/permission`).catch(() => null);
  const { errors, slug, addon } = checkPullRequest({ base, head, author, trusted: ['admin', 'write'].includes(access?.permission) });
  let browser = null;
  try { browser = JSON.parse(process.env.BROWSER_ERRORS); } catch { /* the job did not finish */ }
  if (addon && !Array.isArray(browser)) errors.push('The add-on could not be opened in a browser. Push again to repeat the check.');
  if (addon && browser?.length) errors.push(...browser.map((error) => `In the browser: ${error}`));

  const kind = repo.endsWith('/templates') ? 'layouts' : 'widgets';
  const plain = errors.map((error) => `- ${error.replace(/[`\r\n]+/g, ' ')}`).join('\n');
  const text = errors.length ? `### Not ready yet\n\nPlease fix this and push again:\n\n\`\`\`\n${plain}\n\`\`\``
    : addon ? `### All checks passed\n\nIn a few minutes you can try it on the test site: https://test-the.click/marketplace/${kind}/${slug}\n\nOur team tries it there too. It appears on make-a.click after the merge.`
    : '### All checks passed';
  console.log(plain || 'All checks passed.');
  const comments = await github('GET', `issues/${number}/comments?per_page=100`);
  const mine = comments.find((comment) => comment.user?.login === 'github-actions[bot]' && comment.body?.startsWith(MARK));
  const body = { body: `${MARK}\n${text}` };
  await (mine ? github('PATCH', `issues/comments/${mine.id}`, body) : github('POST', `issues/${number}/comments`, body));
  await github('PATCH', `check-runs/${CHECK_ID}`, {
    status: 'completed', conclusion: errors.length ? 'failure' : 'success', output: { title: errors.length ? 'Not ready yet' : 'All checks passed', summary: text },
  });
}
