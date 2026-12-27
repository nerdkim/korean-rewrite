/* Session을 시작할 때 이 도구를 설치하고 업데이트하는 hook의 test입니다. 설정 파일에 등록하는 명령을 shell에서 그대로 실행하고, GitHub 대신 임시 repository에서 내려받습니다. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { REPOSITORY_URL, SESSION_START_COMMAND, SESSION_START_SCRIPT } from '../scripts/lib/setup.mjs';
import { compareVersions, refreshDue, withLock } from '../scripts/lib/update.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const temporary = [];
const scratch = () => {
  const path = mkdtempSync(join(tmpdir(), 'korean-style-update-'));
  temporary.push(path);
  return path;
};
after(() => temporary.forEach((path) => rmSync(path, { recursive: true, force: true })));

const IDENTITY = { GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.com' };

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf-8', env: { ...process.env, ...IDENTITY } });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/* 지금 작업 중인 파일로 GitHub repository를 대신할 임시 repository를 만듭니다. */
function fakeRepository() {
  const top = scratch();
  git(top, 'init', '-q', '-b', 'main');
  for (const name of ['scripts', 'skill', 'agents', 'output-styles', 'plugin', 'package.json', 'LICENSE', '.gitattributes']) cpSync(join(ROOT, name), join(top, name), { recursive: true });
  mkdirSync(join(top, 'docs'));
  for (const name of ['rules.md', 'limits.md']) cpSync(join(ROOT, 'docs', name), join(top, 'docs', name));
  return {
    top,
    /* 버전을 올려 commit하고, `tag`가 참이면 release처럼 tag도 붙입니다. `change`로 파일을 더 변경할 수 있습니다. */
    commit(version, { tag = true, change = () => {} } = {}) {
      const path = join(top, 'package.json');
      writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf-8')), version }, null, 2));
      change(top);
      git(top, 'add', '-A');
      git(top, 'commit', '-q', '--allow-empty', '-m', `v${version}`);
      if (tag) git(top, 'tag', '-a', `v${version}`, '-m', `v${version}`);
      return this;
    },
  };
}

/* SessionStart hook을 commit한 프로젝트를 새로 clone한 것처럼 만듭니다. 이 도구가 설치한 파일은 없고 설정 파일만 있습니다. */
function clonedProject({ hooks = [{ type: 'command', command: SESSION_START_COMMAND }] } = {}) {
  const project = scratch();
  git(project, 'init', '-q');
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'install.mjs'), '--target', project], { encoding: 'utf-8' });
  assert.equal(r.status, 0, r.stderr);
  const path = join(project, '.claude', 'settings.json');
  const settings = JSON.parse(readFileSync(path, 'utf-8'));
  settings.hooks.SessionStart = hooks.length > 0 ? [{ hooks }] : [];
  writeFileSync(path, JSON.stringify(settings, null, 2));
  git(project, 'add', '-A');
  git(project, 'commit', '-q', '--no-verify', '-m', 'chore: test');
  git(project, 'clean', '-fdxq');
  rmSync(join(project, '.git', 'hooks', 'commit-msg'), { force: true });
  assert.ok(!existsSync(join(project, '.korean-style')));
  return project;
}

/* 컴퓨터 한 대에서 session을 시작하는 환경을 만듭니다. `git clone`이 GitHub 대신 임시 repository를 읽도록 주소를 대체합니다. */
function machine(source) {
  const cacheHome = scratch();
  const cache = join(cacheHome, 'korean-rewrite');
  const env = {
    ...process.env, ...IDENTITY, XDG_CACHE_HOME: cacheHome,
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.file://${source}.insteadOf`, GIT_CONFIG_VALUE_0: REPOSITORY_URL,
  };
  delete env.KOREAN_STYLE_RULES;
  return {
    cache,
    env,
    start(project, extra = {}) {
      const r = spawnSync('/bin/sh', ['-c', SESSION_START_COMMAND], { cwd: project, encoding: 'utf-8', input: '{"source":"startup"}', env: { ...env, CLAUDE_PROJECT_DIR: project, ...extra } });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim() === '' ? null : JSON.parse(r.stdout);
    },
    refresh() {
      const r = spawnSync(process.execPath, [join(cache, this.current(), SESSION_START_SCRIPT), '--refresh'], { encoding: 'utf-8', env });
      assert.equal(r.status, 0, r.stderr);
    },
    current: () => readFileSync(join(cache, 'current'), 'utf-8').trim(),
  };
}

const installed = (project) => readFileSync(join(project, '.korean-style', 'version'), 'utf-8').trim();

/* PATH 맨 앞에 둘 directory를 만들고 그 안에 가짜 명령을 만듭니다. */
function fakeCommands(scripts) {
  const bin = scratch();
  for (const [name, body] of Object.entries(scripts)) writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return `${bin}:${process.env.PATH}`;
}

/* 문법이 틀린 파일을 만들어 script를 실행하지 못하게 합니다. */
const breakFile = (rel) => (top) => writeFileSync(join(top, rel), 'const = ;\n');
const restoreFile = (rel) => (top) => cpSync(join(ROOT, rel), join(top, rel));

test('새로 clone한 프로젝트를 열면 최신 release를 설치하고 Git이 추적하는 파일은 변경하지 않는다', () => {
  const { top } = fakeRepository().commit('1.0.0').commit('1.1.0');
  const project = clonedProject();
  const pc = machine(top);
  const out = pc.start(project);
  assert.match(out.systemMessage, /1\.1\.0/);
  assert.deepEqual(out.hookSpecificOutput, { hookEventName: 'SessionStart', reloadSkills: true });
  assert.equal(installed(project), '1.1.0');
  for (const rel of ['.claude/skills/korean-rewrite/SKILL.md', '.claude/skills/korean-answer/hooks/register.mjs', '.claude/agents/korean-writer.md', '.claude/output-styles/korean-style.md', '.git/hooks/commit-msg']) {
    assert.ok(existsSync(join(project, rel)), rel);
  }
  assert.equal(git(project, 'status', '--porcelain'), '');
  assert.deepEqual(readdirSync(pc.cache).sort(), ['1.1.0', 'checked', 'current']);
  assert.ok(!readdirSync(join(project, '.korean-style')).some((name) => /staging|lock/.test(name)), '임시 파일이 남았습니다');

  /* 이미 설치된 프로젝트에서는 아무 일도 하지 않고, 같은 컴퓨터의 다른 프로젝트에는 내려받지 않고 설치합니다. */
  assert.equal(pc.start(project), null);
  rmSync(top, { recursive: true, force: true });
  assert.match(pc.start(clonedProject()).systemMessage, /1\.1\.0/);
});

test('새 release가 나오면 background에서 내려받고 다음 session부터 설치한다', async () => {
  const repository = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(repository.top);
  pc.start(project);
  repository.commit('1.1.0');
  assert.equal(pc.start(project), null, '확인할 때가 되지 않았으면 확인하지 않습니다');
  utimesSync(join(pc.cache, 'checked'), new Date(0), new Date(0));
  assert.equal(pc.start(project), null, 'Session은 새 release를 확인하는 작업이 끝나기를 기다리지 않습니다');
  assert.equal(installed(project), '1.0.0');
  for (let i = 0; pc.current() !== '1.1.0' && i < 300; i += 1) await new Promise((done) => setTimeout(done, 100));
  assert.match(pc.start(project).systemMessage, /1\.1\.0/);
  assert.equal(installed(project), '1.1.0');
  assert.equal(git(project, 'status', '--porcelain'), '');
});

test('자체 검사를 통과하지 못한 release는 설치하지 않고 이전 버전을 유지한다', () => {
  const repository = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(repository.top);
  pc.start(project);
  repository.commit('1.1.0', { change: (top) => writeFileSync(join(top, 'scripts', 'lib', 'check.mjs'), 'export {};\n') });
  pc.refresh();
  assert.equal(pc.current(), '1.0.0');
  assert.match(readFileSync(join(pc.cache, 'failed'), 'utf-8'), /1\.1\.0/);
  assert.equal(pc.start(project), null);
  assert.equal(installed(project), '1.0.0');

  /* 이 도구를 처음 내려받는 컴퓨터에도 설치하지 않고 이유를 알립니다. */
  const other = clonedProject();
  const newComputer = machine(repository.top);
  assert.match(newComputer.start(other).systemMessage, /설치하지 못했습니다.*1\.1\.0/);
  assert.ok(!existsSync(join(other, '.korean-style')));
  assert.deepEqual(readdirSync(newComputer.cache).sort(), ['failed', 'waiting']);

  /* 문제를 해결한 release가 나오면 실패 기록을 삭제하고 그 release를 사용합니다. */
  repository.commit('1.2.0', { change: (top) => cpSync(join(ROOT, 'scripts', 'lib', 'check.mjs'), join(top, 'scripts', 'lib', 'check.mjs')) });
  pc.refresh();
  assert.equal(pc.current(), '1.2.0');
  assert.ok(!existsSync(join(pc.cache, 'failed')));
  assert.deepEqual(readdirSync(pc.cache).filter((name) => /^(next|first)/.test(name)), []);
});

test('업데이트 코드나 hook을 실행할 수 없는 release는 사용하지 않는다', () => {
  const repository = fakeRepository().commit('1.0.0');
  const pc = machine(repository.top);
  pc.start(clonedProject());
  const releases = [['1.1.0', 'scripts/lib/update.mjs'], ['1.2.0', 'scripts/hooks/commit-msg.mjs']];
  for (const [version, rel] of releases) {
    repository.commit(version, { change: breakFile(rel) });
    pc.refresh();
    assert.equal(pc.current(), '1.0.0', rel);
    restoreFile(rel)(repository.top);
  }
  repository.commit('1.3.0');
  pc.refresh();
  assert.equal(pc.current(), '1.3.0');
});

test('내려받아 둔 사본이 손상돼 실행되지 않으면 다음 session에서 다시 내려받는다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(top);
  pc.start(project);
  const rel = 'scripts/lib/update.mjs';
  breakFile(rel)(join(pc.cache, '1.0.0'));
  assert.equal(pc.start(project), null);
  /* 사본이 실행되지 않으면 사용할 버전의 기록을 삭제해 다음 session이 다시 내려받게 합니다. */
  assert.ok(!existsSync(join(pc.cache, 'current')));
  pc.start(project);
  assert.equal(readFileSync(join(pc.cache, '1.0.0', rel), 'utf-8'), readFileSync(join(ROOT, rel), 'utf-8'));
  /* Node.js를 실행하지 못한 것이 원인이면 사본을 다시 내려받지 않습니다. */
  assert.equal(pc.start(project, { PATH: fakeCommands({ node: 'exit 1' }) }), null);
  assert.equal(pc.current(), '1.0.0');
});

test('Node.js가 없거나 버전이 낮은 컴퓨터에서는 내려받지 않고 오류 없이 끝난다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(top);
  for (const PATH of [scratch(), fakeCommands({ node: 'exit 1' })]) {
    assert.equal(pc.start(project, { PATH }), null);
    assert.ok(!existsSync(pc.cache));
  }
});

test('Git이 줄바꿈을 CRLF로 변경하는 컴퓨터에도 검사기를 설치한다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(top);
  pc.start(project, { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_1: 'core.autocrlf', GIT_CONFIG_VALUE_1: 'true' });
  assert.equal(installed(project), '1.0.0');
  const check = spawnSync(process.execPath, [join(project, '.korean-style', 'scripts', 'check-korean.mjs'), '--text', '확인했어요.'], { cwd: project, encoding: 'utf-8', env: { ...process.env, CLAUDE_PROJECT_DIR: project } });
  assert.equal(check.status, 1, check.stdout);
});

test('자동으로 설치할 때 commit-msg hook은 기본 위치에만 만들고 삭제한 hook은 다시 만들지 않는다', () => {
  const repository = fakeRepository().commit('1.0.0');
  const pc = machine(repository.top);
  const project = clonedProject();
  const hook = join(project, '.git', 'hooks', 'commit-msg');
  pc.start(project);
  assert.ok(existsSync(hook));
  rmSync(hook);
  const shared = clonedProject();
  git(shared, 'config', 'core.hooksPath', '.githooks');
  repository.commit('1.1.0');
  pc.refresh();
  for (const at of [project, shared]) {
    pc.start(at);
    assert.equal(installed(at), '1.1.0');
    assert.equal(git(at, 'status', '--porcelain'), '');
  }
  assert.ok(!existsSync(hook));
  assert.ok(!existsSync(join(shared, '.githooks')));
  /* Main worktree에서 삭제한 hook도 새 worktree를 만들었다고 해서 다시 만들지는 않습니다. */
  const worktree = join(scratch(), 'worktree');
  git(project, 'worktree', 'add', '-q', '-b', 'test', worktree);
  pc.start(worktree);
  assert.equal(installed(worktree), '1.1.0');
  assert.ok(!existsSync(hook));
});

test('설치할 파일을 Git이 추적하고 있으면 자동으로 변경하지 않고 해결 방법을 알린다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const mine = join(project, '.korean-style', 'scripts', 'mine.mjs');
  mkdirSync(dirname(mine), { recursive: true });
  writeFileSync(mine, '');
  git(project, 'add', '-f', '.korean-style/scripts/mine.mjs');
  assert.match(machine(top).start(project).systemMessage, /설치하지 못했습니다.*\.korean-style\/scripts\/mine\.mjs.*git rm -r --cached/);
  assert.ok(existsSync(mine));
  assert.ok(!existsSync(join(project, '.korean-style', 'version')));
});

test('Monorepo의 package에 자동으로 설치해도 Git이 추적할 파일은 생기지 않는다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const monorepo = scratch();
  git(monorepo, 'init', '-q');
  const project = join(monorepo, 'packages', 'app');
  mkdirSync(project, { recursive: true });
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'install.mjs'), '--target', project], { encoding: 'utf-8' });
  assert.equal(r.status, 0, r.stderr);
  git(monorepo, 'add', '-A');
  assert.deepEqual(git(monorepo, 'ls-files').split('\n'), ['packages/app/.claude/settings.json', 'packages/app/.gitignore']);
  git(monorepo, 'commit', '-q', '-m', 'chore: test');
  git(monorepo, 'clean', '-fdxq');
  machine(top).start(project);
  assert.equal(installed(project), '1.0.0');
  assert.equal(git(monorepo, 'status', '--porcelain'), '');
});

test('Tag 이름과 package.json의 버전이 다른 release는 설치하지 않는다', () => {
  const repository = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(repository.top);
  pc.start(project);
  repository.commit('1.0.1', { tag: false });
  git(repository.top, 'tag', '-a', 'v1.1.0', '-m', 'v1.1.0');
  pc.refresh();
  assert.equal(pc.current(), '1.0.0');
  assert.match(readFileSync(join(pc.cache, 'failed'), 'utf-8'), /1\.1\.0/);
  assert.match(machine(repository.top).start(clonedProject()).systemMessage, /설치하지 못했습니다/);
});

test('0.9.0 이하를 다시 설치한 프로젝트에는 새 버전의 기록이 남아 있어도 새 버전을 설치한다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(top);
  pc.start(project);
  /* 0.9.0 이하의 설치 script는 scripts/를 교체하지만 새 버전이 남긴 버전 기록은 그대로 둡니다. */
  rmSync(join(project, '.korean-style', 'scripts', 'lib', 'update.mjs'));
  assert.equal(installed(project), '1.0.0');
  assert.match(pc.start(project).systemMessage, /1\.0\.0/);
  assert.ok(existsSync(join(project, '.korean-style', 'scripts', 'lib', 'update.mjs')));
});

test('기본 branch에 release하지 않은 commit이나 pre-release tag가 있어도 최신 release를 설치한다', () => {
  const repository = fakeRepository().commit('1.0.0').commit('1.1.0', { tag: false, change: breakFile(SESSION_START_SCRIPT) });
  git(repository.top, 'tag', '-a', 'v1.1.0-rc.1', '-m', 'v1.1.0-rc.1');
  const project = clonedProject();
  assert.match(machine(repository.top).start(project).systemMessage, /1\.0\.0/);
  assert.equal(installed(project), '1.0.0');
});

test('직접 만든 규칙 문서는 자동으로 설치할 때 변경하지 않는다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const rules = readFileSync(join(ROOT, 'docs', 'rules.md'), 'utf-8').replace(/^register:.*$/m, 'register: 해요체');
  mkdirSync(join(project, '.korean-style'));
  writeFileSync(join(project, '.korean-style', 'rules.md'), rules);
  machine(top).start(project);
  assert.equal(readFileSync(join(project, '.korean-style', 'rules.md'), 'utf-8'), rules);
  assert.match(readFileSync(join(project, '.claude', 'output-styles', 'korean-style.md'), 'utf-8'), /말투는 해요체/);
});

test('더 높은 버전을 설치한 프로젝트는 낮은 버전으로 변경하지 않는다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(top);
  pc.start(project);
  writeFileSync(join(project, '.korean-style', 'version'), '1.0.1\n');
  assert.equal(pc.start(project), null);
  assert.equal(installed(project), '1.0.1');
});

test('사본의 파일이 일부 삭제됐으면 다시 내려받아 복구한다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(top);
  pc.start(project);
  rmSync(join(pc.cache, '1.0.0', 'scripts'), { recursive: true });
  assert.equal(pc.start(project)?.systemMessage, undefined);
  assert.ok(existsSync(join(pc.cache, '1.0.0', SESSION_START_SCRIPT)));
  assert.deepEqual(readdirSync(pc.cache).sort(), ['1.0.0', 'checked', 'current']);
});

test('Cache directory가 symlink여도 한 번만 내려받는다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const pc = machine(top);
  const elsewhere = scratch();
  rmSync(dirname(pc.cache), { recursive: true });
  symlinkSync(elsewhere, dirname(pc.cache));
  pc.start(clonedProject());
  assert.deepEqual(readdirSync(join(elsewhere, 'korean-rewrite')).sort(), ['1.0.0', 'checked', 'current']);
});

test('사용하지 않는 이전 버전은 직전 버전만 남기고 삭제한다', () => {
  const repository = fakeRepository().commit('1.0.0');
  const pc = machine(repository.top);
  pc.start(clonedProject());
  for (const version of ['1.1.0', '1.2.0']) {
    repository.commit(version);
    pc.refresh();
  }
  assert.deepEqual(readdirSync(pc.cache).filter((name) => /^\d/.test(name)).sort(), ['1.1.0', '1.2.0']);
});

test('프로젝트 설정에 SessionStart hook이 없으면 이 도구를 설치하지 않는다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject({ hooks: [] });
  assert.equal(machine(top).start(project), null);
  assert.ok(!existsSync(join(project, '.korean-style')));
});

test('내려받지 못하면 오류 없이 session을 시작하고 아무것도 남기지 않는다', () => {
  const project = clonedProject();
  const pc = machine(join(scratch(), 'missing'));
  assert.equal(pc.start(project), null);
  assert.ok(!existsSync(join(project, '.korean-style')));
  assert.deepEqual(readdirSync(pc.cache), []);
  /* 사본을 둘 directory를 만들 수 없어도 오류로 끝나지 않아야 합니다. */
  const file = join(scratch(), 'file');
  writeFileSync(file, '');
  const blocked = machine(join(scratch(), 'missing'));
  blocked.env.XDG_CACHE_HOME = file;
  assert.equal(blocked.start(project), null);
});

test('GitHub의 응답이 느려 내려받지 못하면 1분 뒤부터 한 시간이 될 때까지 다시 시도하지 않는다', async () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(top);
  const waiting = join(pc.cache, 'waiting');
  /* `git`이 끝나지 않게 하고 Claude Code처럼 process를 모두 종료합니다. */
  const child = spawn('sh', ['-c', SESSION_START_COMMAND], { cwd: project, detached: true, stdio: 'ignore', env: { ...pc.env, PATH: fakeCommands({ git: 'exec sleep 60' }), CLAUDE_PROJECT_DIR: project } });
  for (let i = 0; !existsSync(waiting) && i < 100; i += 1) await new Promise((done) => setTimeout(done, 50));
  process.kill(-child.pid);

  /* 1분 내에 시작한 session은 다시 시도하지만 처음 시도한 시각은 그대로 둡니다. 가짜 `date` 명령은 실행할 때마다 앞에서 출력한 시각보다 100초 뒤의 시각을 출력합니다. */
  const minutesAgo = (n) => utimesSync(waiting, new Date(Date.now() - n * 60_000), new Date(Date.now() - n * 60_000));
  const slow = { PATH: fakeCommands({ git: 'touch "$0.ran"; exit 1', date: 'echo x >> "$0.n"; echo $(($(wc -l < "$0.n") * 100))' }) };
  const ran = join(slow.PATH.split(':')[0], 'git.ran');
  minutesAgo(0.5);
  const first = statSync(waiting).mtimeMs;
  assert.equal(pc.start(project, slow), null);
  assert.ok(existsSync(ran));
  assert.equal(statSync(waiting).mtimeMs, first);

  rmSync(ran);
  minutesAgo(5);
  assert.equal(pc.start(project, slow), null);
  assert.ok(!existsSync(ran));
  assert.deepEqual(readdirSync(pc.cache), ['waiting']);

  minutesAgo(90);
  assert.match(pc.start(project).systemMessage, /1\.0\.0/);
  assert.deepEqual(readdirSync(pc.cache).sort(), ['1.0.0', 'checked', 'current']);
});

test('사용자가 만든 같은 이름의 파일이 있으면 덮어쓰지 않고 이유를 알린다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const pc = machine(top);
  for (const rel of ['agents/korean-writer.md', 'output-styles/korean-style.md', 'skills/korean-rewrite/SKILL.md']) {
    const project = clonedProject();
    /* 말투를 변경한 프로젝트에는 규칙 문서도 commit되어 있습니다. */
    mkdirSync(join(project, '.korean-style'));
    cpSync(join(ROOT, 'docs', 'rules.md'), join(project, '.korean-style', 'rules.md'));
    const mine = join(project, '.claude', rel);
    mkdirSync(dirname(mine), { recursive: true });
    writeFileSync(mine, '---\nname: mine\n---\n직접 만든 파일입니다.\n');
    assert.match(pc.start(project).systemMessage, new RegExp(`설치하지 못했습니다.*${rel}`));
    assert.match(readFileSync(mine, 'utf-8'), /직접 만든 파일/, rel);
    assert.ok(!existsSync(join(project, '.korean-style', 'scripts')), rel);
  }
});

test('이전에 설치한 파일이 .claude/에만 남은 프로젝트에도 설치한다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(top);
  pc.start(project);
  rmSync(join(project, '.korean-style'), { recursive: true });
  assert.match(pc.start(project).systemMessage, /1\.0\.0/);
  assert.equal(installed(project), '1.0.0');
});

test('Git hook이 실행한 session에서 이 도구를 내려받아도 commit할 파일은 달라지지 않는다', () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const { env } = machine(top);
  /* Git은 hook을 실행할 때 index 파일의 경로를 환경 변수로 전달합니다. */
  writeFileSync(join(project, '.git', 'hooks', 'prepare-commit-msg'), '#!/bin/sh\nsh -c "$START" < /dev/null > /dev/null\n', { mode: 0o755 });
  writeFileSync(join(project, 'a.txt'), '내용\n');
  git(project, 'add', 'a.txt');
  const files = git(project, 'ls-files');
  writeFileSync(join(project, 'a.txt'), '수정한 내용\n');
  const r = spawnSync('git', ['commit', '-q', '-a', '-m', 'chore: test'], { cwd: project, encoding: 'utf-8', env: { ...env, CLAUDE_PROJECT_DIR: project, START: SESSION_START_COMMAND } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(installed(project), '1.0.0');
  assert.equal(git(project, 'ls-files'), files);
  assert.equal(git(project, 'status', '--porcelain'), '');
});

test('새 컴퓨터에서 session 세 개를 동시에 시작해도 설치된 파일이 섞이지 않는다', async () => {
  const { top } = fakeRepository().commit('1.0.0');
  const project = clonedProject();
  const pc = machine(top);
  const outputs = await Promise.all([1, 2, 3].map(() => new Promise((done) => {
    const child = spawn('sh', ['-c', SESSION_START_COMMAND], { cwd: project, env: { ...pc.env, CLAUDE_PROJECT_DIR: project }, stdio: ['ignore', 'pipe', 'ignore'] });
    let text = '';
    child.stdout.on('data', (chunk) => { text += chunk; });
    child.on('close', () => done(text.trim()));
  })));
  /* 다른 session이 먼저 설치했어도 이 도구 없이 시작한 session은 새 skill을 다시 읽어야 합니다. */
  for (const text of outputs) assert.equal(JSON.parse(text).hookSpecificOutput?.reloadSkills, true, text);
  assert.equal(installed(project), '1.0.0');
  assert.deepEqual(readdirSync(pc.cache).sort(), ['1.0.0', 'checked', 'current']);
  const check = spawnSync(process.execPath, [join(project, '.korean-style', 'scripts', 'check-korean.mjs'), '--self-check'], { cwd: project, env: { ...process.env, CLAUDE_PROJECT_DIR: project } });
  assert.equal(check.status, 0);
});

test('다른 process가 lock을 사용하고 있으면 작업을 실행하지 않고, 중단된 process가 남긴 lock은 삭제한다', () => {
  const lock = join(scratch(), 'a.lock');
  mkdirSync(lock);
  let ran = 0;
  assert.equal(withLock(lock, () => { ran += 1; }), false);
  utimesSync(lock, new Date(0), new Date(0));
  assert.equal(withLock(lock, () => { ran += 1; }), true);
  assert.equal(ran, 1);
  assert.ok(!existsSync(lock));
});

test('컴퓨터 시계가 실제 시각보다 빠른 동안 만든 파일이 남아 있어도 업데이트를 계속한다', () => {
  const cache = scratch();
  const future = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  writeFileSync(join(cache, 'checked'), '');
  assert.equal(refreshDue(cache), false);
  utimesSync(join(cache, 'checked'), future, future);
  assert.equal(refreshDue(cache), true);
  const lock = join(cache, 'a.lock');
  mkdirSync(lock);
  utimesSync(lock, future, future);
  assert.equal(withLock(lock, () => {}), true);
});

test('버전은 숫자로 비교하고 형식이 다르면 가장 낮은 버전으로 본다', () => {
  assert.ok(compareVersions('0.10.0', '0.9.9') > 0);
  assert.ok(compareVersions('0.9.0', '1.0.0') < 0);
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
  for (const unknown of ['', undefined, 'main']) assert.ok(compareVersions(unknown, '0.0.1') < 0, String(unknown));
});
