import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { INSTALLED_DIR } from './paths.mjs';

/* Hook script가 없는 worktree에서 UserPromptSubmit hook이 Claude에게 전하는 안내입니다. Hook 명령이 이 안내를 작은따옴표로 감싸므로 안내에는 작은따옴표를 넣지 않습니다. */
export const MISSING_SCRIPTS_NOTICE =
  '이 worktree에는 한국어 작성 도구의 hook script(.korean-style/scripts/)가 없어서 한국어 검사가 동작하지 않습니다. ' +
  '이 script는 Git에서 제외되며 session을 시작할 때 자동으로 설치됩니다. 지금 이 script가 없으면 프로젝트가 자동 설치를 사용하지 않거나 자동 설치에 실패한 것입니다. ' +
  '사용자에게 프로젝트 root directory에서 설치 명령을 실행해야 하며 Git과 Node.js 20 이상이 필요하다고 알려 주십시오. ' +
  '예: npx -y github:nerdkim/korean-rewrite --target .';

/*
 * Claude Code 2.1.310은 이 환경 변수에 값이 없으면 API 요청에 `thinking.display: "updates"`를 넣습니다.
 * 그러면 server는 Claude가 도구를 호출하는 사이에 쓴 진행 보고 가운데 일부를 그대로 보내지 않고 요약한 문장으로 바꿔 보냅니다.
 * 이 문장은 Claude가 쓴 글이 아니어서 skill과 output style을 거치지 않습니다. Hook도 이 문장을 검사하지 못합니다.
 * 값을 0으로 두면 server는 요약한 문장 대신 빈 블록을 보내고 화면에는 아무 문장도 나오지 않습니다.
 */
export const PROGRESS_SUMMARY_ENV = 'CLAUDE_CODE_THINKING_DISPLAY_UPDATES';

/* 받은 값을 Claude Code가 끔으로 읽는지 봅니다. */
export function isOffValue(value) {
  if (value === undefined || value === null) return false;
  return ['0', 'false', 'no', 'off'].includes(String(value).trim().toLowerCase());
}

/* settings.json에 넣을 hook 명령을 만듭니다. 설치한 프로젝트에서는 hook script를 Git에서 제외하므로 repository를 새로 clone하면 script가 없습니다. 이때 node가 "Cannot find module"로 실패하지 않도록 script가 있을 때만 실행합니다. Script가 없으면 UserPromptSubmit hook만 안내를 남깁니다. 다른 hook은 아무것도 하지 않습니다. 이 도구의 repository에는 script가 commit되어 있으므로 script를 바로 실행합니다. */
export function hookCommand(name, installed = true) {
  const script = `$CLAUDE_PROJECT_DIR/${installed ? `${INSTALLED_DIR}/` : ''}scripts/hooks/${name}.mjs`;
  if (!installed) return `node "${script}"`;
  const notice = name === 'userprompt' ? `; else echo '${MISSING_SCRIPTS_NOTICE}'` : '';
  return `f="${script}"; if [ -f "$f" ]; then node "$f"${notice}; fi`;
}

/* 이 도구를 내려받을 repository입니다. */
export const REPOSITORY_URL = 'https://github.com/nerdkim/korean-rewrite';

/* SessionStart hook이 실행하는 script입니다. 프로젝트마다 commit한 hook 명령이 이 경로를 사용하므로 다른 곳으로 옮기지 않습니다. */
export const SESSION_START_SCRIPT = 'scripts/hooks/sessionstart.mjs';

/*
 * SessionStart hook의 명령입니다. 이 컴퓨터에 내려받아 둔 사본의 script를 실행하고, 사본이 없으면 버전이 가장 높은 release를 먼저 내려받습니다.
 * 이 명령은 프로젝트마다 commit되어 나중에 변경하기 어렵습니다. 따라서 이 명령은 사본을 찾거나 내려받아 script를 실행하기만 합니다. 나머지 일은 script가 합니다.
 * - Node.js가 없거나 버전이 20보다 낮은 컴퓨터에서는 이 도구를 실행할 수 없으므로 내려받지 않습니다.
 * - Git hook이 Claude Code를 실행하면 Git이 설정한 환경 변수가 이 명령에도 전달됩니다. 그대로 두면 `git clone`이 프로젝트의 index를 덮어쓰므로 이 변수를 먼저 삭제합니다.
 * - 내려받지 못하면 오류 없이 끝납니다. 이때는 UserPromptSubmit hook이 설치 명령을 안내합니다.
 * - GitHub의 응답이 느린 환경에서 session을 시작할 때마다 기다리지 않도록, 내려받기 전에 `waiting` 파일을 만듭니다. 이 파일을 만들고 1분이 지난 뒤부터 60분이 될 때까지는 내려받기를 다시 시도하지 않습니다. 1분 동안은 동시에 시작한 다른 session도 내려받을 수 있습니다.
 * - 이 파일은 script가 내려받은 사본을 사용하기로 정하면 삭제합니다. 사본을 사용하지 않기로 하면 이 파일이 남으므로 약 한 시간 동안 다시 내려받지 않습니다. 인터넷에 연결되지 않아 4초 내에 실패했을 때도 삭제하므로 다음 session이 바로 다시 시도합니다.
 * - Node.js를 실행할 수 있는데도 script가 오류로 끝나면 사본이 손상된 것으로 보고 사용할 버전의 기록을 삭제합니다. 그러면 다음 session이 release를 다시 내려받습니다.
 */
export const SESSION_START_COMMAND = [
  'command -v node >/dev/null 2>&1 || exit 0',
  `n() { node -e 'process.exit(parseInt(process.versions.node) < 20 ? 1 : 0)' 2>/dev/null; }`,
  'unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_COMMON_DIR',
  'd="${XDG_CACHE_HOME:-$HOME/.cache}/korean-rewrite"',
  `f="$d/$(cat "$d/current" 2>/dev/null)/${SESSION_START_SCRIPT}"`,
  'w="$d/waiting"',
  `if [ ! -f "$f" ] && [ -z "$(find "$w" -mmin +1 -mmin -60 2>/dev/null)" ] && n; then ${[
    'mkdir -p "$d"',
    '[ -n "$(find "$w" -mmin -60 2>/dev/null)" ] || touch "$w"',
    's=$(date +%s)',
    't="$d/first-$$"',
    `u=${REPOSITORY_URL}`,
    'export GIT_TERMINAL_PROMPT=0',
    `v="$(git ls-remote --tags --refs --sort=-v:refname "$u" | grep -Eo 'v[0-9]+[.][0-9]+[.][0-9]+$' | head -n 1)"`,
    `if [ -n "$v" ] && git -c advice.detachedHead=false clone -q --depth 1 --branch "$v" "$u" "$t"; then f="$t/${SESSION_START_SCRIPT}"; elif [ $(($(date +%s) - s)) -lt 4 ]; then rm -f "$w"; fi`,
  ].join('; ')}; fi`,
  'if [ -f "$f" ]; then node "$f" || ! n || rm -f "$d/current"; fi',
  'rm -rf "$d/first-$$"',
].join('; ');

/* 이 도구가 등록한 SessionStart hook인지 봅니다. */
export function isSessionStartHook(hook) {
  return hook?.type === 'command' && typeof hook.command === 'string' &&
    hook.command.includes('korean-rewrite') && hook.command.includes(SESSION_START_SCRIPT);
}

export function readSettings(path) {
  if (!existsSync(path)) return null;
  try {
    const s = JSON.parse(readFileSync(path, 'utf8'));
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('최상위 값이 객체가 아닙니다');
    if (s.hooks !== undefined && (!s.hooks || typeof s.hooks !== 'object' || Array.isArray(s.hooks) ||
      Object.values(s.hooks).some(list => !Array.isArray(list) || list.some(e => !e || !Array.isArray(e.hooks) ||
        e.hooks.some(h => !h || typeof h !== 'object'))))) throw new Error('hooks 형식이 올바르지 않습니다');
    return s;
  } catch (error) { throw new Error(`설정 파일을 읽을 수 없습니다: ${path} (${error.message})`); }
}

function git(root, args) {
  const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

/* `root`가 `git worktree`로 추가한 worktree이면 main worktree의 경로를 돌려줍니다. 아니면 null을 돌려줍니다. */
export function mainWorktree(root) {
  if (!existsSync(join(root, '.git')) || !lstatSync(join(root, '.git')).isFile()) return null;
  const main = git(root, ['worktree', 'list', '--porcelain'])?.split('\n')[0].replace(/^worktree /, '');
  return main && resolve(main) !== resolve(root) ? main : null;
}

export function localSettingsPaths(root) {
  const main = mainWorktree(root);
  return [root, ...(main ? [main] : [])].map((path) => join(path, '.claude/settings.local.json'));
}

/* `root`가 Git repository 안에 있는지 봅니다. Monorepo의 package처럼 `.git`이 상위 directory에 있어도 true를 돌려줍니다. */
export const isInRepository = root => existsSync(join(root, '.git')) || git(root, ['rev-parse', '--is-inside-work-tree']) === 'true';

/* `paths` 가운데 Git이 추적하는 파일을 돌려줍니다. */
export const trackedFiles = (root, paths) => (git(root, ['ls-files', '--', ...paths]) ?? '').split('\n').filter(Boolean);

/* 프로젝트가 자동 업데이트를 사용하는지 봅니다. 사용자 설정에 등록한 hook은 모든 프로젝트에서 실행됩니다. 이 hook을 등록하지 않은 프로젝트에 설치하지 않도록 프로젝트의 설정 파일만 확인합니다. */
export function usesAutoUpdate(root) {
  return [join(root, '.claude/settings.json'), ...localSettingsPaths(root)].some((path) => {
    try {
      return (readSettings(path)?.hooks?.SessionStart ?? []).some((entry) => entry.hooks.some(isSessionStartHook));
    } catch {
      return false;
    }
  });
}

export function commitHookPath(root) {
  if (!existsSync(join(root, '.git'))) return null;
  const path = git(root, ['rev-parse', '--git-path', 'hooks/commit-msg']);
  return path ? resolve(root, path) : null;
}

/* 이 도구가 설치한 commit-msg hook에 든 문구입니다. 0.9.0 이하가 설치한 hook에도 이 문구가 있습니다. */
const HOOK_MARKER = 'korean-style commit hook';

/*
 * `.git/hooks/commit-msg`에 설치하는 script입니다. 여러 worktree가 이 hook을 함께 사용해도 commit하는 worktree의 검사기를 실행합니다.
 * Git을 사용하는 GUI 프로그램은 shell 설정을 읽지 않아 Node.js를 찾지 못할 수 있습니다. 이때 commit이 실패하지 않도록 검사하지 않고 끝냅니다.
 */
const COMMIT_LAUNCHER = `#!/bin/sh
# ${HOOK_MARKER}
command -v node >/dev/null 2>&1 || exit 0
root="$(git rev-parse --show-toplevel)" || exit 0
script="$root/.korean-style/scripts/hooks/commit-msg.mjs"
if [ ! -f "$script" ] && grep -Eq '"name": *"korean-rewrite"' "$root/package.json" 2>/dev/null; then
  script="$root/scripts/hooks/commit-msg.mjs"
fi
[ -f "$script" ] || exit 0
CLAUDE_PROJECT_DIR="$root" exec node "$script" "$@"
`;

export function commitHookState(root) {
  const path = commitHookPath(root);
  if (!path) return { state: 'not-git' };
  let stat;
  try { stat = lstatSync(path); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (!stat) return { state: 'missing', path };
  const link = stat.isSymbolicLink() ? readlinkSync(path) : '';
  const ownedLink = /(?:^|\/)\.korean-style\/scripts\/hooks\/commit-msg\.mjs$/.test(link) ||
    (link && resolve(dirname(path), link) === join(root, 'scripts/hooks/commit-msg.mjs'));
  if (!existsSync(path)) return { state: 'broken', path, owned: ownedLink };
  const body = readFileSync(path, 'utf8');
  const owned = ownedLink || body.includes(HOOK_MARKER);
  const mode = stat.isSymbolicLink() ? lstatSync(resolve(dirname(path), link)).mode : stat.mode;
  return { state: owned ? 'owned' : 'occupied', path, executable: !!(mode & 0o111), current: body === COMMIT_LAUNCHER };
}

export function installCommitHook(root, dry = false) {
  const current = commitHookState(root);
  if (current.state === 'not-git' || current.state === 'occupied' ||
      (current.state === 'broken' && !current.owned)) return current;
  if (current.current && current.executable) return { ...current, state: 'already' };
  if (dry) return { ...current, state: 'would' };
  mkdirSync(dirname(current.path), { recursive: true });
  rmSync(current.path, { force: true });
  writeFileSync(current.path, COMMIT_LAUNCHER, { mode: 0o755 });
  return { state: 'linked', path: current.path };
}

/*
 * 자동으로 설치하거나 업데이트할 때 commit-msg hook을 설치합니다. 사용자가 설치 명령을 실행한 것이 아니므로 다음 두 경우에는 hook을 만들지 않습니다.
 * - `core.hooksPath`로 hook의 위치를 변경한 repository입니다. 그 위치는 Git이 추적하는 directory이거나 다른 repository와 함께 사용하는 directory일 수 있습니다.
 * - 이 도구를 설치한 적이 있는데(`first`가 false) hook이 없는 프로젝트입니다. 사용자가 hook을 삭제한 것으로 봅니다.
 */
export function updateCommitHook(root, first) {
  const current = commitHookState(root);
  if (git(root, ['config', 'core.hooksPath']) || (current.state === 'missing' && !first)) return current;
  return installCommitHook(root);
}

export function reportCommitHook(result) {
  const labels = { linked: 'commit-msg hook을 설치했습니다', already: 'commit-msg hook이 이미 설치되어 있습니다',
    occupied: '다른 commit-msg hook이 이미 있어 이 도구의 hook을 설치하지 않았습니다. 사람이 직접 하거나 다른 프로그램으로 하는 commit도 검사하려면 기존 hook이 검사기를 실행하도록 수정해야 합니다',
    broken: '기존 commit-msg hook의 symlink가 끊겼습니다. 그 hook을 복구해야 합니다',
    'not-git': '프로젝트 root directory에 .git이 없어 commit-msg hook은 설치하지 않습니다.', would: 'commit-msg hook을 설치할 경로입니다' };
  console.log(`${labels[result.state] ?? result.state}${result.path ? `: ${result.path}` : ''}`);
}
