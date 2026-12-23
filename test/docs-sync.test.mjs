/* 동작을 바꾼 요청을 마칠 때 문서 확인을 요구하는 이 repository의 Stop hook을 검사합니다. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOOK = join(ROOT, '.claude', 'hooks', 'docs-sync.mjs');

const temporary = [];
after(() => temporary.forEach((path) => rmSync(path, { recursive: true, force: true })));

function scratch(prefix = 'korean-rewrite-docs-sync-') {
  const path = mkdtempSync(join(tmpdir(), prefix));
  temporary.push(path);
  return path;
}

/* 사용자의 Git 설정과 commit hook이 결과를 바꾸지 않게 합니다. */
function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf-8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function write(top, rel, text) {
  mkdirSync(dirname(join(top, rel)), { recursive: true });
  writeFileSync(join(top, rel), text);
}

const RULES = (extra = '') => `# 검사 규칙\n\n규칙 설명입니다.\n\n\`\`\`korean-style-rules\nregister: 합니다체\n${extra}\`\`\`\n`;

/* 동작을 바꾸는 파일, 문서, test를 commit한 repository입니다. */
function repo() {
  const top = scratch();
  git(top, 'init', '-q');
  write(top, 'scripts/check.mjs', 'export const a = 1;\n');
  write(top, 'README.md', '# 도구\n');
  write(top, 'docs/usage.md', '# 사용 방법\n');
  write(top, 'docs/rules.md', RULES());
  write(top, 'test/check.test.mjs', '');
  git(top, 'add', '-A');
  git(top, 'commit', '-q', '-m', 'init');
  return top;
}

/* Hook을 실행하고 hook이 Claude Code에 출력한 결정을 돌려줍니다. Hook이 아무것도 출력하지 않으면 null을 돌려줍니다. */
function stop(top, input = {}) {
  const r = spawnSync('node', [HOOK], {
    input: JSON.stringify({ hook_event_name: 'Stop', cwd: top, stop_hook_active: false, ...input }),
    encoding: 'utf-8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: top },
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim() === '' ? null : JSON.parse(r.stdout);
}

test('이 repository의 .claude/settings.json은 Stop 단계에 문서 확인 hook을 등록한다', () => {
  const settings = JSON.parse(readFileSync(join(ROOT, '.claude', 'settings.json'), 'utf-8'));
  const commands = (settings.hooks?.Stop ?? []).flatMap((group) => group.hooks ?? []).map((hook) => hook.command ?? '');
  assert.ok(commands.some((command) => command.includes('.claude/hooks/docs-sync.mjs')), commands.join('\n'));
});

test('문서와 test만 고쳤으면 문서 확인을 요구하지 않는다', () => {
  const top = repo();
  assert.equal(stop(top), null);
  write(top, 'README.md', '# 도구\n\n설명을 추가했습니다.\n');
  write(top, 'docs/usage.md', '# 사용 방법\n\n바뀐 설명입니다.\n');
  write(top, 'test/check.test.mjs', '// test\n');
  assert.equal(stop(top), null);
});

test('`scripts/`의 파일을 고치면 바꾼 파일과 확인할 문서를 알리고 작업을 이어 가게 한다', () => {
  const top = repo();
  write(top, 'scripts/check.mjs', 'export const a = 2;\n');
  const decision = stop(top);
  assert.equal(decision?.decision, 'block');
  assert.match(decision.reason, /`scripts\/check\.mjs`/);
  assert.match(decision.reason, /`README\.md`/);
  assert.match(decision.reason, /`docs\/usage\.md`/);
  assert.match(decision.reason, /`npm run gate`/);
  assert.match(decision.reason, /아직 수정한 문서는 없습니다/);
});

test('같은 변경에는 문서 확인을 다시 요구하지 않고 동작을 다시 바꾸면 다시 요구한다', () => {
  const top = repo();
  write(top, 'scripts/check.mjs', 'export const a = 2;\n');
  assert.equal(stop(top)?.decision, 'block');
  assert.equal(stop(top), null);
  /* 요구를 받고 문서만 고친 변경에는 다시 요구하지 않습니다. */
  write(top, 'README.md', '# 도구\n\n바뀐 동작을 적었습니다.\n');
  assert.equal(stop(top), null);
  write(top, 'scripts/check.mjs', 'export const a = 3;\n');
  const again = stop(top);
  assert.equal(again?.decision, 'block');
  assert.match(again.reason, /이미 수정한 문서\(`README\.md`\)/);
});

test('Stop hook이 이미 작업을 이어 가게 했으면 문서 확인을 요구하지 않고 다음 요청 때 요구한다', () => {
  const top = repo();
  write(top, 'scripts/check.mjs', 'export const a = 2;\n');
  assert.equal(stop(top, { stop_hook_active: true }), null);
  assert.equal(stop(top)?.decision, 'block');
});

test('규칙 문서는 규칙 블록을 바꿨을 때만 동작을 바꾸는 파일로 본다', () => {
  const top = repo();
  write(top, 'docs/rules.md', RULES().replace('규칙 설명입니다.', '규칙 설명을 고쳤습니다.'));
  assert.equal(stop(top), null);
  write(top, 'docs/rules.md', RULES('advisory-rules: native-verb\n'));
  const decision = stop(top);
  assert.equal(decision?.decision, 'block');
  assert.match(decision.reason, /`docs\/rules\.md`의 규칙 블록/);
});

test('Git이 추적하지 않는 새 skill, mod, 평가 입력 파일도 동작을 바꾸는 파일로 본다', () => {
  const top = repo();
  write(top, 'skill/new/SKILL.md', '# skill\n');
  write(top, 'plugin/new/hooks/register.mjs', 'export const register = () => {};\n');
  write(top, 'test/fixtures/eval/new.json', '[]\n');
  const reason = stop(top)?.reason ?? '';
  assert.match(reason, /`skill\/new\/SKILL\.md`/);
  assert.match(reason, /`plugin\/new\/hooks\/register\.mjs`/);
  assert.match(reason, /`test\/fixtures\/eval\/new\.json`/);
});

test('Commit했지만 push하지 않은 변경은 보고 push한 변경은 보지 않는다', () => {
  const remote = scratch('korean-rewrite-docs-sync-remote-');
  git(remote, 'init', '-q', '--bare');
  const top = repo();
  git(top, 'remote', 'add', 'origin', remote);
  git(top, 'push', '-q', '-u', 'origin', 'HEAD');
  write(top, 'scripts/check.mjs', 'export const a = 2;\n');
  git(top, 'commit', '-q', '-am', 'change');
  assert.equal(stop(top)?.decision, 'block');
  git(top, 'push', '-q');
  write(top, 'README.md', '# 도구\n\n바뀐 동작을 적었습니다.\n');
  assert.equal(stop(top), null);
});

test('Git repository가 아니면 아무것도 출력하지 않는다', () => {
  assert.equal(stop(scratch()), null);
});
