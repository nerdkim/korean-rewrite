/* 이 컴퓨터에 내려받아 둔 이 도구의 사본을 관리합니다. 새 release가 나오면 새 사본을 내려받아 사용할 버전을 변경합니다. 이 컴퓨터에서 `SessionStart` hook을 등록한 프로젝트에는 모두 이 사본의 파일을 설치합니다. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { INSTALLED_DIR } from './paths.mjs';
import { REPOSITORY_URL, SESSION_START_COMMAND, SESSION_START_SCRIPT } from './setup.mjs';

/* 새 release를 확인하는 간격입니다. */
const CHECK_INTERVAL = 60 * 60 * 1000;

/* 내려받다가 중단되어 남은 directory를 삭제하기까지 기다리는 시간입니다. */
const LEFTOVER_AGE = 60 * 60 * 1000;

/* 사본을 두는 directory입니다. SessionStart hook의 명령도 같은 경로를 사용합니다. */
export const cacheDir = () => join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'korean-rewrite');

function readText(path) {
  try {
    return readFileSync(path, 'utf-8').trim();
  } catch {
    return '';
  }
}

/* 파일이나 directory를 마지막으로 변경한 뒤 지난 시간(밀리초)입니다. 없으면 무한대를 돌려줍니다. 컴퓨터 시계가 실제 시각보다 빠른 동안 만든 파일은 변경 시각이 미래일 수 있습니다. 이때 지난 시간이 음수가 되면 새 release를 확인하지 않고 오래된 lock도 삭제하지 않으므로 절댓값을 돌려줍니다. */
function ageOf(path) {
  try {
    return Math.abs(Date.now() - statSync(path).mtimeMs);
  } catch {
    return Infinity;
  }
}

/* `1.2.3` 형식의 버전을 비교합니다. `a`가 더 낮으면 음수를, 더 높으면 양수를 돌려줍니다. 버전이 없거나 형식이 다르면 가장 낮은 버전으로 봅니다. */
export function compareVersions(a, b) {
  const parts = (version) => (/^\d+\.\d+\.\d+$/.test(version ?? '') ? version.split('.').map(Number) : [-1, -1, -1]);
  const other = parts(b);
  return parts(a).map((n, i) => n - other[i]).find((n) => n !== 0) ?? 0;
}

/* 이 도구의 사본에 적힌 버전입니다. */
export const versionOf = (tool) => JSON.parse(readFileSync(join(tool, 'package.json'), 'utf-8')).version;

/*
 * 프로젝트에 설치된 버전입니다. 설치되지 않았거나 0.9.0 이하이면 빈 문자열을 돌려줍니다.
 * 0.9.0 이하의 설치 script는 버전을 기록하지 않습니다. 그래서 새 버전을 설치한 프로젝트에 0.9.0 이하를 다시 설치하면 새 버전의 기록이 그대로 남습니다. 따라서 0.10.0부터 설치하는 파일이 있을 때만 이 기록을 사용합니다.
 */
export function installedVersion(root) {
  const installed = join(root, INSTALLED_DIR);
  return existsSync(join(installed, 'scripts', 'lib', 'update.mjs')) ? readText(join(installed, 'version')) : '';
}

/* 이 컴퓨터에서 사용하는 사본의 버전입니다. */
export const currentVersion = (cache) => readText(join(cache, 'current'));

/* 마지막 업데이트가 실패했으면 그 버전과 이유를 담은 문자열을 돌려줍니다. */
export const lastFailure = (cache) => readText(join(cache, 'failed'));

/* 새 release를 확인할 때가 됐는지 봅니다. */
export const refreshDue = (cache) => ageOf(join(cache, 'checked')) > CHECK_INTERVAL;

/*
 * Lock directory를 만들어 한 번에 한 process만 `run`을 실행하게 합니다. 다른 process가 실행하고 있으면 `wait`밀리초까지 기다립니다.
 * `stale`밀리초보다 오래된 lock은 중단된 process가 남긴 것으로 보고 삭제합니다. 끝내 실행하지 못하면 false를 돌려줍니다.
 */
export function withLock(path, run, { wait = 0, stale = 2 * 60 * 1000 } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  const until = Date.now() + wait;
  for (;;) {
    try {
      mkdirSync(path);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (ageOf(path) > stale) rmSync(path, { recursive: true, force: true });
    else if (Date.now() >= until) return false;
    else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
  try {
    run();
    return true;
  } finally {
    rmSync(path, { recursive: true, force: true });
  }
}

/* Background에서도 실행하므로 계정이나 암호를 입력해야 하면 Git이 입력을 기다리지 않고 오류로 끝나게 합니다. */
const git = (args) => spawnSync('git', args, { encoding: 'utf-8', timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });

/* GitHub에 있는 가장 높은 release 버전입니다. 확인하지 못하면 빈 문자열을 돌려줍니다. */
function latestRelease() {
  const tags = git(['ls-remote', '--tags', '--refs', REPOSITORY_URL]).stdout ?? '';
  return [...tags.matchAll(/refs\/tags\/v(\d+\.\d+\.\d+)$/gm)].map((m) => m[1]).sort(compareVersions).at(-1) ?? '';
}

/* 내려받은 사본을 버전 이름의 directory로 옮기고 이 컴퓨터에서 사용할 버전으로 정합니다. 동시에 시작한 session들이 같은 버전을 내려받을 수 있으므로 한 번에 한 process만 옮깁니다. 옮기지 못하면 null을 돌려줍니다. */
function adopt(cache, copy, version) {
  const target = join(cache, version);
  const moved = withLock(join(cache, 'adopt.lock'), () => {
    if (currentVersion(cache) === version && existsSync(join(target, SESSION_START_SCRIPT))) {
      /* 다른 session이 같은 버전을 먼저 내려받았으면 그 사본을 사용합니다. */
      rmSync(copy, { recursive: true, force: true });
    } else {
      /* 같은 버전의 손상된 사본이 남아 있으면 삭제하고 교체합니다. */
      rmSync(target, { recursive: true, force: true });
      renameSync(copy, target);
    }
    const next = join(cache, `current-${process.pid}`);
    writeFileSync(next, `${version}\n`);
    renameSync(next, join(cache, 'current'));
    /* 방금 GitHub에서 내려받았으므로 다음 확인은 한 시간 뒤에 합니다. */
    writeFileSync(join(cache, 'checked'), '');
    for (const name of ['waiting', 'failed']) rmSync(join(cache, name), { force: true });
  }, { wait: 5_000 });
  return moved ? target : null;
}

/*
 * 내려받은 사본이 정상으로 동작하는지 확인합니다. 지금 버전의 SessionStart hook을 등록한 빈 프로젝트를 만들고, 새 사본이 그 프로젝트에 자동으로 설치되는지 봅니다.
 * 설치된 버전이 `version`과 같고, 설치한 검사기가 자체 검사를 통과하고, hook script를 모두 import할 수 있어야 합니다.
 */
function works(copy, version) {
  if (!existsSync(join(copy, SESSION_START_SCRIPT))) return false;
  const top = mkdtempSync(join(tmpdir(), 'korean-rewrite-check-'));
  try {
    const project = join(top, 'project');
    const cache = join(top, 'korean-rewrite');
    for (const path of [join(project, '.claude'), cache]) mkdirSync(path, { recursive: true });
    writeFileSync(join(project, '.claude', 'settings.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: SESSION_START_COMMAND }] }] } }));
    /* 새 사본이 이 확인을 하면서 또 새 release를 찾지 않게 합니다. */
    writeFileSync(join(cache, 'checked'), '');
    const env = { ...process.env, CLAUDE_PROJECT_DIR: project, XDG_CACHE_HOME: top };
    delete env.KOREAN_STYLE_RULES;
    const run = (...args) => spawnSync(process.execPath, args, { cwd: project, env, stdio: 'ignore', timeout: 60_000 }).status === 0;
    const scripts = join(project, INSTALLED_DIR, 'scripts');
    const hooks = () => readdirSync(join(scripts, 'hooks')).map((name) => pathToFileURL(join(scripts, 'hooks', name)).href);
    return run(join(copy, SESSION_START_SCRIPT)) &&
      installedVersion(project) === version &&
      run(join(scripts, 'check-korean.mjs'), '--self-check') &&
      run('--input-type=module', '-e', `await Promise.all(${JSON.stringify(hooks())}.map((url) => import(url)))`);
  } finally {
    rmSync(top, { recursive: true, force: true });
  }
}

/* 사용하지 않을 사본을 삭제하고 이유를 기록합니다. */
function reject(cache, copy, reason) {
  rmSync(copy, { recursive: true, force: true });
  writeFileSync(join(cache, 'failed'), `${reason}\n`);
  return null;
}

/* 내려받은 사본이 정상으로 동작하면 이 컴퓨터에서 사용할 버전으로 정합니다. 그렇지 않으면 null을 돌려줍니다. */
const accept = (cache, copy, version) =>
  works(copy, version) ? adopt(cache, copy, version) : reject(cache, copy, `${version} 버전이 자체 검사를 통과하지 못했습니다.`);

/* Release 하나를 내려받아 이 컴퓨터에서 사용할 버전으로 정합니다. */
function download(cache, version) {
  const copy = join(cache, `next-${process.pid}`);
  const cloned = git(['-c', 'advice.detachedHead=false', 'clone', '-q', '--depth', '1', '--branch', `v${version}`, REPOSITORY_URL, copy]).status === 0;
  return cloned ? accept(cache, copy, version) : reject(cache, copy, `${version} 버전을 내려받지 못했습니다.`);
}

/* 사용하지 않는 사본을 삭제합니다. 교체하기 전의 버전은 지금 실행 중인 session이 읽고 있을 수 있으므로 남깁니다. */
function cleanUp(cache, keep) {
  for (const name of readdirSync(cache)) {
    const path = join(cache, name);
    const old = /^\d+\.\d+\.\d+$/.test(name) && !keep.includes(name);
    const leftover = /^(?:first|next|current)-\d+$/.test(name) && ageOf(path) > LEFTOVER_AGE;
    if (old || leftover) rmSync(path, { recursive: true, force: true });
  }
}

/* 새 release가 있는지 확인하고, 있으면 내려받아 이 컴퓨터에서 사용할 버전으로 정합니다. */
export function refresh(cache = cacheDir()) {
  return withLock(join(cache, 'refresh.lock'), () => {
    writeFileSync(join(cache, 'checked'), '');
    const before = currentVersion(cache);
    const latest = latestRelease();
    if (compareVersions(latest, before) > 0) download(cache, latest);
    else if (latest !== '') rmSync(join(cache, 'failed'), { force: true });
    cleanUp(cache, [before, currentVersion(cache)]);
  }, { stale: 10 * 60 * 1000 });
}

/*
 * `tool`이 SessionStart hook의 명령으로 처음 내려받은 사본(`first-<PID>`)이면 이 컴퓨터에서 사용할 사본으로 정합니다. 이미 정해 둔 사본이면 그대로 돌려줍니다.
 * 사본이 정상으로 동작하지 않거나 `package.json`의 버전이 tag와 다르면 사용하지 않고 null을 돌려줍니다.
 */
export function adoptFirstCopy(cache, tool) {
  /* Node.js는 실행한 script의 경로에서 symlink를 실제 경로로 변경하므로 비교할 경로도 똑같이 변경합니다. */
  if (!/^first-\d+$/.test(basename(tool)) || dirname(tool) !== realpathSync(cache)) return tool;
  const version = versionOf(tool);
  const tags = (git(['-C', tool, 'tag', '--points-at', 'HEAD']).stdout ?? '').split('\n');
  return tags.includes(`v${version}`) ? accept(cache, tool, version) : reject(cache, tool, `Tag와 package.json의 버전(${version})이 다릅니다.`);
}
