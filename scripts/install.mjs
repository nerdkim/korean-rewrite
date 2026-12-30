#!/usr/bin/env node
/* 이 도구를 다른 프로젝트에 설치합니다. */
import {
  cpSync,
  existsSync,
  mkdirSync,
  lstatSync,
  readdirSync,
  realpathSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { INSTALLED_DIR, isEntryPoint, rulesDocIn } from './lib/paths.mjs';
import { canonicalRegister, loadRules } from './lib/rules.mjs';
import { readSettings, localSettingsPaths, installCommitHook, updateCommitHook, reportCommitHook, hookCommand, isInRepository, isOffValue, isSessionStartHook, mainWorktree, trackedFiles, PROGRESS_SUMMARY_ENV, SESSION_START_COMMAND } from './lib/setup.mjs';
export { installCommitHook, reportCommitHook } from './lib/setup.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_ROOT = resolve(HERE, '..');

/* 설치할 skill입니다. */
const SKILL_NAMES = ['korean-style', 'korean-rewrite'];

/* Skill 하나를 설치할 경로입니다. */
const skillDirFor = (name) => join('.claude', 'skills', name);

/* .gitignore와 경로 검사에 쓰는 POSIX 형식 skill 경로입니다. */
const skillDirPosixFor = (name) => `.claude/skills/${name}`;

/* SKILL.md와 함께 설치할 참고 파일 directory입니다. */
const SKILL_REFERENCES = 'references';

/* 참고 파일 directory가 있는 skill입니다. */
const skillsWithReferences = () => SKILL_NAMES.filter((name) => existsSync(join(SOURCE_ROOT, 'skill', name, SKILL_REFERENCES)));

/* Output style을 둘 directory입니다. */
const OUTPUT_STYLE_DIR = join('.claude', 'output-styles');

/* .gitignore와 경로 검사에 쓰는 POSIX 형식 output style 경로입니다. */
const OUTPUT_STYLE_DIR_POSIX = '.claude/output-styles';

/* Output style의 이름입니다. */
const OUTPUT_STYLE_NAME = 'korean-style';

/* 설치할 agent입니다. */
const AGENT_NAMES = ['korean-writer'];

/* Agent 하나를 설치할 경로입니다. */
const agentPathFor = (name) => join('.claude', 'agents', `${name}.md`);

/* .gitignore와 경로 검사에 쓰는 POSIX 형식 agent 경로입니다. */
const agentPathPosixFor = (name) => `.claude/agents/${name}.md`;

/* 답변을 화면에 표시하기 전에 확인하는 Claude Code mod입니다. Claude Code는 `.claude/skills/` 아래에 있는 plugin을 load합니다. */
const PLUGIN_NAME = 'korean-answer';
const PLUGIN_DIR = join('.claude', 'skills', PLUGIN_NAME);
const PLUGIN_DIR_POSIX = `.claude/skills/${PLUGIN_NAME}`;
const PLUGIN_MANIFEST = '.claude-plugin/plugin.json';

/* 이 도구가 설치한 plugin인지 확인할 때 보는 manifest의 homepage 값입니다. */
const PLUGIN_HOMEPAGE = 'https://github.com/nerdkim/korean-rewrite';

/* 이 도구가 설치한 agent 파일에 든 문구입니다. 이 문구가 없는 같은 이름의 파일은 사용자가 만든 파일로 보고 덮어쓰지 않습니다. */
const AGENT_MARKER = 'korean-style이 설치한 파일입니다.';

/* 설치할 agent 파일의 frontmatter 첫 줄에 설치 표시 문구를 YAML 주석으로 넣습니다. 이 repository의 원본에는 이 문구를 두지 않습니다. */
export function agentWithMarker(body) {
  return body.replace(/^---\n/, `---\n# ${AGENT_MARKER} 직접 수정한 내용은 재설치할 때 설치 script가 덮어씁니다.\n`);
}

/* 이 도구의 repository나 내려받아 둔 사본에서만 쓰는 script입니다. 경로는 `scripts/`를 기준으로 적습니다. */
export const REPOSITORY_ONLY_SCRIPTS = ['install.mjs', 'eval-korean.mjs', 'eval-judge.mjs', 'eval-reviewer.mjs', 'render-compare.mjs', 'lib/eval.mjs', 'hooks/sessionstart.mjs'];

/* .gitignore에서 이 도구가 넣은 줄을 알아볼 때 쓰는 주석 줄입니다. */
const GITIGNORE_MARKER = '# korean-style이 설치한 파일입니다. 이 가운데 직접 고쳐도 되는 파일은 rules.md뿐입니다.';

/* 0.3.0까지 쓰던 주석 줄입니다. 다시 설치하면 설치 script가 새 주석 줄로 바꿉니다. */
const OLD_GITIGNORE_MARKERS = [
  '# korean-style 설치 산출물입니다. rules.md만 이 프로젝트의 것입니다',
  '# korean-style이 설치한 파일입니다. 직접 고치는 파일은 rules.md뿐입니다',
  '# korean-style이 설치한 파일입니다. 이 가운데 직접 고치는 파일은 rules.md뿐입니다.',
];

/* 설치할 프로젝트의 .gitignore에 추가할 줄입니다. */
export const GITIGNORE_LINES = [
  GITIGNORE_MARKER,
  `${INSTALLED_DIR}/*`,
  `!${INSTALLED_DIR}/rules.md`,
  `!${INSTALLED_DIR}/defaults.sha256`,
  ...SKILL_NAMES.map((name) => `${skillDirPosixFor(name)}/`),
  `${PLUGIN_DIR_POSIX}/`,
  `${OUTPUT_STYLE_DIR_POSIX}/${OUTPUT_STYLE_NAME}.md`,
  ...AGENT_NAMES.map(agentPathPosixFor),
];

/* `claude --worktree`로 worktree를 만들 때 Claude Code가 복사할 파일 목록입니다. 형식은 .gitignore와 같습니다. */
const WORKTREE_INCLUDE = '.worktreeinclude';

/* settings.json에서 이 도구의 hook 명령을 알아볼 때 찾는 경로입니다. */
const MARKER = `${INSTALLED_DIR}/scripts/hooks/`;

/* 검토 hook은 background에서 실행됩니다. 검토 model이 파일, commit 메시지, PR과 issue 글에서 고칠 표현을 지적하면 Claude Code가 그 지적을 Claude에게 전달해 작업을 이어 가게 합니다. Hook은 검토 model의 답을 `reviewer-timeout`까지 기다리므로 hook의 시간 제한은 그보다 넉넉히 둡니다. */
const REVIEW_HOOK = { script: 'review.mjs', command: hookCommand('review'), asyncRewake: true, timeout: 300 };

const HOOKS = [
  {
    event: 'SessionStart',
    script: 'sessionstart.mjs',
    command: SESSION_START_COMMAND,
    owns: isSessionStartHook,
    statusMessage: '한국어 작성 도구의 버전을 확인하는 중',
    timeout: 30,
  },
  {
    event: 'UserPromptSubmit',
    script: 'userprompt.mjs',
    command: hookCommand('userprompt'),
    statusMessage: 'Claude에게 skill을 먼저 호출하라고 알리는 중',
  },
  {
    event: 'PreToolUse',
    script: 'pretooluse.mjs',
    matcher: 'Write|Edit|MultiEdit|NotebookEdit|AskUserQuestion|ExitPlanMode|SendUserFile|Task|Agent|Bash',
    command: hookCommand('pretooluse'),
    statusMessage: '한국어 문체 검사 중',
  },
  {
    event: 'Stop',
    script: 'stop.mjs',
    command: hookCommand('stop'),
    statusMessage: '최종 답변 문체 검사 중',
  },
  { event: 'Stop', ...REVIEW_HOOK },
  { event: 'SubagentStop', ...REVIEW_HOOK },
];

/* settings.json에 넣을 hook 항목입니다. */
function hookEntry(spec) {
  return {
    type: 'command',
    command: spec.command,
    ...(spec.statusMessage ? { statusMessage: spec.statusMessage } : {}),
    ...(spec.asyncRewake ? { asyncRewake: true } : {}),
    ...(spec.timeout ? { timeout: spec.timeout } : {}),
  };
}

export const RULES_REGISTER_LINE = /^register:.*$/m;

/* 기본 말투입니다. 이 말투로 기본 규칙을 그대로 쓰는 프로젝트에는 규칙 문서를 만들지 않습니다. */
const DEFAULT_REGISTER = '합니다체';

/* 말투별 문구를 담은 파일의 이름입니다. */
export const REGISTER_FRAGMENTS = {
  합니다체: 'hapnida.md',
  해요체: 'hayo.md',
  혼용: 'honyong.md',
};

/* Skill과 output style에서 말투별 문구가 들어갈 구간입니다. */
export const REGISTER_SLOT = /<!-- register:begin -->[\s\S]*?<!-- register:end -->/;

/* Skill과 output style의 말투 구간을 고른 말투의 문구로 바꿉니다. */
export function skillWithRegister(body, fragment) {
  const filled = `<!-- register:begin -->\n${fragment.trim()}\n<!-- register:end -->`;
  return body.replace(REGISTER_SLOT, () => filled);
}

/* Plugin의 manifest에 이 도구의 버전을 적습니다. */
export function pluginManifest(body, version) {
  const { name, ...rest } = JSON.parse(body);
  return `${JSON.stringify({ name, version, ...rest }, null, 2)}\n`;
}

/* 이 도구가 설치한 plugin이면 true를 돌려줍니다. Manifest를 읽지 못하면 사용자가 만든 plugin으로 봅니다. */
function ownsPlugin(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8')).homepage === PLUGIN_HOMEPAGE;
  } catch {
    return false;
  }
}

/* Hook 설정을 합칩니다. */
export function mergeHookSettings(existing, hooks = HOOKS) {
  const out = { ...(existing ?? {}), hooks: { ...(existing?.hooks ?? {}) } };
  const added = [];
  for (const event of [...new Set(hooks.map((spec) => spec.event))]) {
    const specs = hooks.filter((spec) => spec.event === event);
    const found = new Set();
    const list = (out.hooks[event] ?? []).flatMap(entry => {
      const kept = entry.hooks.filter(h => {
        const owner = specs.find((spec) => (spec.owns ? spec.owns(h) : h.type === 'command' && typeof h.command === 'string' &&
          h.command.includes(`${MARKER}${spec.script}`)));
        if (owner) found.add(owner.script);
        return owner === undefined;
      });
      return kept.length ? [{ ...entry, hooks: kept }] : [];
    });
    for (const spec of specs) list.push({ ...(spec.matcher ? { matcher: spec.matcher } : {}), hooks: [hookEntry(spec)] });
    out.hooks[event] = list;
    if (specs.some((spec) => !found.has(spec.script))) added.push(event);
  }
  return { settings: out, added };
}

/* 이 도구가 등록한 SessionStart hook을 삭제합니다. 프로젝트가 등록한 다른 SessionStart hook은 남깁니다. */
export function withoutAutoUpdate(settings) {
  const { SessionStart = [], ...others } = settings.hooks ?? {};
  const kept = SessionStart.flatMap((entry) => {
    const hooks = entry.hooks.filter((hook) => !isSessionStartHook(hook));
    return hooks.length > 0 ? [{ ...entry, hooks }] : [];
  });
  return { ...settings, hooks: { ...(kept.length > 0 ? { SessionStart: kept } : {}), ...others } };
}

/* Claude Code가 commit 메시지와 PR 설명에 생성 표시를 붙이지 않게 합니다. 프로젝트 설정의 `attribution`에 `commit`이나 `pr` 값이 이미 있으면 그대로 두고 없는 값만 빈 문자열로 채웁니다. */
export function mergeAttribution(settings) {
  const out = settings === null || typeof settings !== 'object' ? {} : { ...settings };
  const current = out.attribution !== null && typeof out.attribution === 'object' && !Array.isArray(out.attribution) ? out.attribution : {};
  out.attribution = { ...current, commit: current.commit ?? '', pr: current.pr ?? '' };
  return out;
}

/* Server가 요약한 진행 보고가 화면에 나오지 않도록 프로젝트 설정의 `env`에 끄는 값을 넣습니다. 프로젝트가 이미 값을 정해 두었으면 그대로 둡니다. */
export function mergeEnv(settings) {
  const out = settings === null || typeof settings !== 'object' ? {} : { ...settings };
  const current = out.env !== null && typeof out.env === 'object' && !Array.isArray(out.env) ? out.env : {};
  out.env = { ...current, [PROGRESS_SUMMARY_ENV]: current[PROGRESS_SUMMARY_ENV] ?? '0' };
  return out;
}

/* 프로젝트 설정에서 고른 output style이 없을 때만 이 도구의 output style을 기본값으로 둡니다. */
export function mergeOutputStyle(settings, name = OUTPUT_STYLE_NAME) {
  const out = settings === null || typeof settings !== 'object' ? {} : { ...settings };
  const current = out.outputStyle;
  if (typeof current === 'string' && current.length > 0) return { settings: out, set: false, kept: current };
  out.outputStyle = name;
  return { settings: out, set: true, kept: null };
}

export function mergeGitignore(existing, lines = GITIGNORE_LINES) {
  const original = typeof existing === 'string' ? existing : '';
  const before = original.split('\n').map((line) => (OLD_GITIGNORE_MARKERS.includes(line) ? GITIGNORE_MARKER : line)).join('\n');
  if (before.includes(GITIGNORE_MARKER)) {
    const missing = lines.filter(line => !before.split('\n').includes(line));
    const text = missing.length ? `${before.trimEnd()}\n${missing.join('\n')}\n` : before;
    return { text, added: text !== original };
  }
  if (before.includes(INSTALLED_DIR)) return { text: before, added: false };
  const head = before.length === 0 || before.endsWith('\n') ? before : `${before}\n`;
  const gap = head.length === 0 || head.endsWith('\n\n') ? '' : '\n';
  return { text: `${head}${gap}${lines.join('\n')}\n`, added: true };
}

function selfCheck() {
  let failed = 0;
  const report = (ok, label) => {
    if (!ok) failed += 1;
    process.stdout.write(`${ok ? '  성공' : '  실패'} ${label}\n`);
  };

  report(mergeHookSettings({}).added.length === 5, '빈 설정이면 event 다섯 개에 hook을 추가한다');
  report(mergeHookSettings(null).added.length === 5, '설정 파일이 없어도 event 다섯 개에 hook을 추가한다');

  /* 두 번 합쳐도 항목 수가 증가하면 안 됩니다. */
  const once = mergeHookSettings({}).settings;
  const twice = mergeHookSettings(once);
  report(
    twice.added.length === 0 && twice.settings.hooks.PreToolUse.length === 1 && twice.settings.hooks.Stop.length === 2,
    '두 번 설치해도 항목 수가 증가하지 않는다',
  );

  /* 설치할 프로젝트에 다른 hook이 이미 있으면 그 hook이 남아야 합니다. */
  const mine = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo 남의 hook' }] }] } };
  const merged = mergeHookSettings(mine).settings;
  report(
    merged.hooks.Stop.length === 3 && merged.hooks.Stop[0].hooks[0].command === 'echo 남의 hook',
    '프로젝트에 있던 hook을 지우지 않는다',
  );

  /* 검토 hook을 `asyncRewake`로 등록해야 hook이 background에서 실행되고 종료 코드 2로 끝났을 때 Claude Code가 지적을 Claude에게 전달합니다. */
  const review = merged.hooks.Stop.at(-1).hooks[0];
  report(review.asyncRewake === true && review.command.includes('review.mjs'), '검토 hook을 background에서 실행되고 지적을 Claude에게 전할 수 있는 hook으로 등록한다');

  /* 설정의 다른 부분도 남아야 합니다. */
  const withEnv = mergeHookSettings({ env: { FOO: 'bar' } }).settings;
  report(withEnv.env?.FOO === 'bar', 'hook이 아닌 다른 설정은 지우지 않는다');

  /* 말투를 바꿀 때 `register:` 줄만 바뀌는지 확인합니다. */
  const swapped = 'register: 합니다체\nbanned-address: 당신\n'.replace(RULES_REGISTER_LINE, 'register: 해요체');
  report(swapped === 'register: 해요체\nbanned-address: 당신\n', '말투를 바꾸면 register 줄만 바뀐다');

  /* 말투별 문구가 register 표시 사이에만 들어가는지 확인합니다. */
  const body = '# 제목\n<!-- register:begin -->\n예전 문구입니다.\n<!-- register:end -->\n남은 산문입니다.\n';
  const filled = skillWithRegister(body, '새 문구입니다.');
  report(
    filled.includes('새 문구입니다.') && !filled.includes('예전 문구입니다.') && filled.includes('남은 산문입니다.'),
    '말투별 문구는 register 표시 사이에만 들어간다',
  );

  /* 달러 기호가 치환 패턴으로 읽히면 파일에 쓰는 내용이 달라집니다. */
  report(skillWithRegister(body, '값은 $1 입니다.').includes('$1'), '문구의 달러 기호를 치환 패턴으로 읽지 않는다');

  /* 말투 이름 세 개에 각각 문구 파일이 있어야 합니다. */
  report(
    Object.keys(REGISTER_FRAGMENTS).length === 3 &&
      Object.values(REGISTER_FRAGMENTS).every((name) => existsSync(join(SOURCE_ROOT, 'skill', 'korean-style', 'register', name))),
    '말투 이름마다 문구 파일이 있다',
  );

  /* 설치할 agent마다 원본 파일이 있고 설치할 내용의 frontmatter 안에 설치 표시 문구가 들어가야 합니다. */
  report(
    AGENT_NAMES.every((name) => {
      const path = join(SOURCE_ROOT, 'agents', `${name}.md`);
      if (!existsSync(path)) return false;
      const installed = agentWithMarker(readFileSync(path, 'utf8'));
      return installed.startsWith('---\n# ') && installed.split('\n---\n')[0].includes(AGENT_MARKER);
    }),
    '설치할 agent 파일마다 frontmatter에 설치 표시 문구가 들어간다',
  );

  /* 설치할 plugin의 manifest에는 이 도구가 설치했다는 표시와 버전이 있어야 합니다. */
  const manifest = JSON.parse(pluginManifest(readFileSync(join(SOURCE_ROOT, 'plugin', PLUGIN_NAME, PLUGIN_MANIFEST), 'utf8'), '1.2.3'));
  report(
    manifest.name === PLUGIN_NAME && manifest.version === '1.2.3' && manifest.homepage === PLUGIN_HOMEPAGE,
    '설치할 plugin의 manifest에 이름, 버전, homepage가 들어간다',
  );

  /* 생성 표시 설정은 빠진 값만 채웁니다. */
  report(
    JSON.stringify(mergeAttribution({}).attribution) === JSON.stringify({ commit: '', pr: '' }) &&
      mergeAttribution({ attribution: { commit: '직접 정한 값' } }).attribution.commit === '직접 정한 값',
    '생성 표시 설정은 빠진 값만 빈 문자열로 채운다',
  );

  /* 진행 보고 요약을 끄는 값은 프로젝트가 값을 정하지 않았을 때만 넣습니다. */
  report(
    mergeEnv({}).env[PROGRESS_SUMMARY_ENV] === '0' &&
      mergeEnv({ env: { [PROGRESS_SUMMARY_ENV]: '1' } }).env[PROGRESS_SUMMARY_ENV] === '1' &&
      mergeEnv({ env: { FOO: 'bar' } }).env.FOO === 'bar',
    '진행 보고 요약을 끄는 값은 프로젝트가 정하지 않았을 때만 넣는다',
  );

  /* 빈 .gitignore에 줄을 추가하고, 두 번 추가해도 줄이 쌓이지 않는지 확인합니다. */
  const ignoreOnce = mergeGitignore('');
  report(ignoreOnce.added && ignoreOnce.text.includes(`${INSTALLED_DIR}/*`), '빈 gitignore에 줄을 추가한다');
  report(mergeGitignore(ignoreOnce.text).added === false, '두 번 추가해도 줄이 쌓이지 않는다');

  /* 규칙 문서를 Git에서 빼면 repository를 새로 clone한 사람은 그 프로젝트에서 고친 값을 받지 못합니다. */
  report(ignoreOnce.text.includes(`!${INSTALLED_DIR}/rules.md`), '규칙 문서는 Git에서 제외하지 않는다');

  /* Directory 자체를 빼면 git이 그 안을 보지 않아서 부정 pattern이 적용되지 않습니다. */
  report(!new RegExp(`^\\${INSTALLED_DIR}/$`, 'm').test(ignoreOnce.text), 'directory 자체가 아니라 그 안의 파일을 Git에서 제외한다');

  /* 설치하면서 남의 줄을 지우면 사용자에게 피해를 줍니다. */
  const keepMine = mergeGitignore('node_modules/\ndist/\n');
  report(keepMine.text.startsWith('node_modules/\ndist/\n'), '프로젝트에 있던 gitignore 줄을 지우지 않는다');

  /* 이 도구의 경로가 이미 적힌 파일은 손대지 않습니다. */
  report(mergeGitignore(`${INSTALLED_DIR}/\n`).added === false, '이 도구의 경로가 이미 적힌 gitignore는 손대지 않는다');

  /* 예전 버전의 주석은 새 주석으로 바뀌어야 하고 이 도구의 주석 줄은 하나만 남아야 합니다. */
  for (const old of OLD_GITIGNORE_MARKERS) {
    const legacy = mergeGitignore(`${old}\n${INSTALLED_DIR}/*\n`);
    report(
      legacy.added && legacy.text.split('\n').filter((line) => line.startsWith('# korean-style')).length === 1 && legacy.text.includes(GITIGNORE_MARKER),
      `예전 버전의 주석을 새 문구로 바꾼다: ${old}`,
    );
  }

  process.stdout.write(failed === 0 ? '자체 검사 통과\n' : `자체 검사 실패: ${failed}건\n`);
  return failed === 0;
}

const usage = '사용법: --target <경로> [--register 합니다체|해요체|혼용] [--activate] [--no-auto-update] [--dry-run] [--force] | --self-check';
const hashRules = text => createHash('sha256').update(text.replaceAll('\r\n', '\n').replace(RULES_REGISTER_LINE, 'register:')).digest('hex');

/* 규칙 문서에 적힌 말투입니다. 규칙 문서가 없거나 `register:` 줄이 없으면 기본 말투를 돌려줍니다. */
const registerIn = text => canonicalRegister(text?.match(RULES_REGISTER_LINE)?.[0].split(':')[1].trim() || DEFAULT_REGISTER);

const readIfExists = path => (existsSync(path) ? readFileSync(path, 'utf8') : null);

function assertWritablePath(root, rel) {
  let path = root;
  for (const part of rel.split('/')) {
    path = join(path, part);
    try {
      if (lstatSync(path).isSymbolicLink()) throw new Error(`설치 경로의 symlink는 덮어쓰지 않습니다: ${path}`);
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  if (existsSync(path) && lstatSync(path).isDirectory()) {
    for (const entry of readdirSync(path)) assertWritablePath(root, `${rel}/${entry}`);
  }
}

/* 이 컴퓨터에서 이 도구를 설치한 적이 있는 프로젝트인지 봅니다. 규칙 문서는 repository에 commit되어 이 도구를 설치하지 않은 컴퓨터에도 있을 수 있습니다. 그래서 규칙 문서가 있는지는 확인하지 않습니다. */
const wasInstalled = root => ['version', 'scripts'].some((name) => existsSync(join(root, INSTALLED_DIR, name)));

/* 이 도구가 설치한 skill이나 output style인지 봅니다. 이런 파일에는 말투 구간을 표시한 주석이 있습니다. */
const isInstalledText = path => REGISTER_SLOT.test(readIfExists(path) ?? '');

/* 설치할 경로에 symlink나 사용자가 만든 같은 이름의 파일이 있으면 오류를 발생시켜 설치를 중단합니다. 파일을 쓰기 전에 호출합니다. */
function assertInstallable(root, extra = []) {
  for (const rel of [INSTALLED_DIR, ...SKILL_NAMES.map(skillDirPosixFor), PLUGIN_DIR_POSIX,
    `${OUTPUT_STYLE_DIR_POSIX}/${OUTPUT_STYLE_NAME}.md`, ...AGENT_NAMES.map(agentPathPosixFor), ...extra]) assertWritablePath(root, rel);
  if (!wasInstalled(root)) {
    const others = SKILL_NAMES.filter(name => !isInstalledText(join(root, skillDirFor(name), 'SKILL.md')));
    const style = `${OUTPUT_STYLE_DIR_POSIX}/${OUTPUT_STYLE_NAME}.md`;
    for (const rel of [...others.map(name => `${skillDirPosixFor(name)}/SKILL.md`),
      ...skillsWithReferences().filter(name => others.includes(name)).map(name => `${skillDirPosixFor(name)}/${SKILL_REFERENCES}`),
      ...(isInstalledText(join(root, style)) ? [] : [style])]) {
      if (existsSync(join(root, rel))) throw new Error(`같은 이름의 기존 파일은 덮어쓰지 않습니다: ${rel}`);
    }
  }
  /* 설치 script는 0.4.0부터 agent를 설치하므로 같은 이름의 agent 파일이 있는지 다시 설치할 때도 확인합니다. 설치 표시 문구가 없는 같은 이름의 파일은 사용자가 만든 agent로 봅니다. */
  for (const name of AGENT_NAMES) {
    const body = readIfExists(join(root, agentPathFor(name)));
    if (body !== null && !body.includes(AGENT_MARKER)) throw new Error(`같은 이름의 기존 파일은 덮어쓰지 않습니다: ${agentPathPosixFor(name)}`);
  }
  if (existsSync(join(root, PLUGIN_DIR)) && !ownsPlugin(join(root, PLUGIN_DIR, PLUGIN_MANIFEST))) {
    throw new Error(`같은 이름의 기존 plugin은 덮어쓰지 않습니다: ${PLUGIN_DIR_POSIX}. 이 plugin을 다른 곳으로 옮기거나 삭제한 뒤 다시 설치해야 합니다.`);
  }
}

/* 이 도구가 설치하는 파일과 directory입니다. 모두 Git에서 제외됩니다. */
const INSTALLED_PATHS = [...['scripts', 'docs', 'LICENSE', 'version'].map(name => `${INSTALLED_DIR}/${name}`), ...SKILL_NAMES.map(skillDirPosixFor),
  PLUGIN_DIR_POSIX, `${OUTPUT_STYLE_DIR_POSIX}/${OUTPUT_STYLE_NAME}.md`, ...AGENT_NAMES.map(agentPathPosixFor)];

/* 기존 directory를 다른 이름으로 옮깁니다. Docker image에 들어 있던 directory처럼 이름을 변경할 수 없으면 삭제합니다. */
function moveAside(target, aside) {
  try {
    renameSync(target, aside);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    rmSync(target, { recursive: true });
  }
}

/*
 * 검사기, skill, output style, agent, mod와 commit-msg hook을 설치합니다. 설치하는 파일은 모두 Git에서 제외됩니다. 프로젝트의 규칙 문서와 설정 파일은 변경하지 않습니다.
 * `auto`는 SessionStart hook이 자동으로 설치할 때 true입니다. 이때는 Git이 추적하는 파일을 변경하지 않으며, 설치할 파일을 Git이 추적하고 있으면 오류를 발생시킵니다.
 * 설치하는 동안에도 다른 session의 hook이 실행될 수 있습니다. 따라서 설치할 파일을 임시 directory에 모두 만든 뒤 이름을 변경해 기존 파일과 교체합니다. 버전 파일은 마지막에 교체합니다. 그래서 설치가 중간에 중단되면 이전 버전이 그대로 적혀 있어 다음 session이 다시 설치합니다.
 */
export function installFiles(root, { auto = false } = {}) {
  assertInstallable(root);
  const tracked = auto ? trackedFiles(root, INSTALLED_PATHS) : [];
  if (tracked.length > 0) {
    throw new Error(`이 도구가 설치하는 파일을 Git이 추적하고 있습니다(${tracked[0]}${tracked.length > 1 ? ` 등 ${tracked.length}개` : ''}). ` +
      `자동으로 설치하고 업데이트하려면 git rm -r --cached로 이 파일의 추적을 해제하고 commit해야 합니다.`);
  }
  const first = ![root, mainWorktree(root)].some(path => path !== null && wasInstalled(path));
  const installDir = join(root, INSTALLED_DIR);
  const register = registerIn(readIfExists(join(installDir, 'rules.md')));
  if (!Object.hasOwn(REGISTER_FRAGMENTS, register)) throw new Error(`알 수 없는 말투입니다: ${register}`);
  const source = (...parts) => join(SOURCE_ROOT, ...parts);
  const read = (...parts) => readFileSync(source(...parts), 'utf8');
  const { version } = JSON.parse(read('package.json'));
  const fragment = read('skill/korean-style/register', REGISTER_FRAGMENTS[register]);

  const staging = join(installDir, `staging-${process.pid}`);
  const staged = [];
  const stage = (rel, make) => {
    const path = join(staging, String(staged.length));
    make(path);
    staged.push({ path, target: join(root, rel) });
  };
  const copyOf = (...parts) => path => cpSync(source(...parts), path, { recursive: true });
  const textOf = body => path => writeFileSync(path, body);
  try {
    mkdirSync(staging, { recursive: true });
    /* 재설치, 자동 업데이트, 평가, 비교 이미지 생성은 이 도구의 repository나 내려받아 둔 사본에서만 합니다. 따라서 이 작업에 쓰는 script는 설치한 프로젝트에 남기지 않습니다. */
    stage(join(INSTALLED_DIR, 'scripts'), (path) => {
      copyOf('scripts')(path);
      for (const name of REPOSITORY_ONLY_SCRIPTS) rmSync(join(path, name));
    });
    stage(join(INSTALLED_DIR, 'docs'), (path) => {
      mkdirSync(path);
      copyOf('docs/limits.md')(join(path, 'limits.md'));
      copyOf('docs/rules.md')(join(path, 'defaults.md'));
    });
    stage(join(INSTALLED_DIR, 'LICENSE'), copyOf('LICENSE'));
    for (const name of SKILL_NAMES) stage(join(skillDirFor(name), 'SKILL.md'), textOf(skillWithRegister(read('skill', name, 'SKILL.md'), fragment)));
    for (const name of skillsWithReferences()) stage(join(skillDirFor(name), SKILL_REFERENCES), copyOf('skill', name, SKILL_REFERENCES));
    stage(join(OUTPUT_STYLE_DIR, `${OUTPUT_STYLE_NAME}.md`), textOf(skillWithRegister(read('output-styles/korean-style.md'), fragment)));
    for (const name of AGENT_NAMES) stage(agentPathFor(name), textOf(agentWithMarker(read('agents', `${name}.md`))));
    stage(PLUGIN_DIR, (path) => {
      copyOf('plugin', PLUGIN_NAME)(path);
      writeFileSync(join(path, PLUGIN_MANIFEST), pluginManifest(readFileSync(join(path, PLUGIN_MANIFEST), 'utf8'), version));
    });
    stage(join(INSTALLED_DIR, 'version'), textOf(`${version}\n`));
    for (const { path, target } of staged) {
      mkdirSync(dirname(target), { recursive: true });
      /* 파일은 이름을 변경하면 바로 교체되지만 directory는 기존 것을 먼저 옮겨야 합니다. */
      if (existsSync(target) && lstatSync(target).isDirectory()) moveAside(target, `${path}-old`);
      renameSync(path, target);
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  return auto ? updateCommitHook(root, first) : installCommitHook(root);
}

function main() {
  const { values: args } = parseArgs({ options: {
    target: { type: 'string' }, register: { type: 'string' },
    activate: { type: 'boolean' }, 'no-auto-update': { type: 'boolean' }, 'dry-run': { type: 'boolean' }, force: { type: 'boolean' },
    'self-check': { type: 'boolean' }, help: { type: 'boolean' },
  }});
  if (args['self-check']) { process.exitCode = selfCheck() ? 0 : 1; return; }
  if (args.help) { console.log(usage); return; }
  if (!args.target) throw new Error(usage);
  const root = realpathSync(resolve(args.target));
  if (!lstatSync(root).isDirectory()) throw new Error(`--target에는 directory를 지정해야 합니다: ${root}`);
  if (root === realpathSync(SOURCE_ROOT)) throw new Error('이 도구의 repository에는 설치하지 않습니다.');
  const asked = args.register === undefined ? undefined : canonicalRegister(args.register);
  if (asked !== undefined && !Object.hasOwn(REGISTER_FRAGMENTS, asked)) {
    throw new Error('--register는 합니다체, 해요체, 혼용 중 하나여야 합니다.');
  }
  const installDir = join(root, INSTALLED_DIR);
  const rulesTarget = join(installDir, 'rules.md');
  const hashTarget = join(installDir, 'defaults.sha256');
  const before = readIfExists(rulesTarget);
  const register = asked ?? registerIn(before);
  if (!Object.hasOwn(REGISTER_FRAGMENTS, register)) throw new Error(`알 수 없는 말투입니다: ${register}`);
  const defaults = readFileSync(join(SOURCE_ROOT, 'docs/rules.md'), 'utf8').replace(RULES_REGISTER_LINE, `register: ${register}`);
  /* 규칙 문서를 직접 수정했으면 그대로 둡니다. 수정하지 않았으면 새 기본 규칙을 쓰고, 말투도 기본값이면 규칙 문서를 만들지 않습니다. 그러면 업데이트할 때마다 규칙 문서를 commit하지 않아도 됩니다. */
  const refresh = !before || args.force || hashRules(before) === readIfExists(hashTarget)?.trim() || hashRules(before) === hashRules(defaults);
  const ownsRules = !refresh || register !== DEFAULT_REGISTER;
  let rules = refresh ? defaults : before;
  if (asked !== undefined) {
    if (!RULES_REGISTER_LINE.test(rules)) throw new Error('기존 규칙 문서에 register 줄이 없습니다. register 줄을 다시 넣거나 --force를 붙여 다시 설치해야 합니다.');
    rules = rules.replace(RULES_REGISTER_LINE, `register: ${register}`);
  }
  const backup = args.force && before && before !== rules
    ? join(installDir, `rules.backup-${createHash('sha256').update(before).digest('hex').slice(0, 12)}.md`) : null;
  const settingsPath = join(root, '.claude/settings.json');
  const existing = readSettings(settingsPath);
  const local = localSettingsPaths(root).map(path => ({ path, settings: readSettings(path) }));
  const autoUpdate = !args['no-auto-update'];
  const { settings: hooked, added } = mergeHookSettings(autoUpdate ? existing : withoutAutoUpdate(existing ?? {}), autoUpdate ? HOOKS : HOOKS.filter(({ event }) => event !== 'SessionStart'));
  const settings = mergeEnv(mergeAttribution(hooked));
  const style = mergeOutputStyle(args.activate ? { ...settings, outputStyle: OUTPUT_STYLE_NAME } : settings);
  const ignorePath = join(root, '.gitignore');
  const ignoreBefore = readIfExists(ignorePath) ?? '';
  /* Monorepo의 package에는 `.git`이 없지만 설치한 파일은 Git에서 제외해야 합니다. */
  const inRepository = isInRepository(root);
  const hasGit = existsSync(join(root, '.git'));
  const ignore = inRepository ? mergeGitignore(ignoreBefore) : { text: ignoreBefore, added: false };
  /* Git에서 제외한 설치 파일은 새 worktree에 생기지 않습니다. `.gitignore`에 추가한 줄을 `.worktreeinclude`에도 적어 두면 `claude --worktree`로 worktree를 만들 때 Claude Code가 이 파일을 복사합니다. */
  const includePath = join(root, WORKTREE_INCLUDE);
  const includeBefore = readIfExists(includePath) ?? '';
  const include = hasGit ? mergeGitignore(includeBefore) : { text: includeBefore, added: false };

  assertInstallable(root, ['.claude/settings.json', ...(inRepository ? ['.gitignore'] : []), ...(hasGit ? [WORKTREE_INCLUDE] : [])]);
  // Local 설정은 진단만 합니다. 다른 worktree의 settings.local.json도 바꾸지 않습니다.
  console.log(`설치할 프로젝트: ${root}\n말투: ${register}\n${refresh ? '새 기본 규칙을 씁니다.' : '기존 규칙을 유지합니다.'}`);
  if (!refresh) console.log('새 기본 규칙이 필요하면 --force를 붙여 다시 설치해야 합니다. 이때 설치 script가 기존 규칙을 backup합니다.');
  if (backup) console.log(`규칙 backup: ${backup}`);
  if (before && !ownsRules) console.log(`이제 기본 규칙을 ${INSTALLED_DIR}/docs/defaults.md에서 읽으므로 ${INSTALLED_DIR}/rules.md와 defaults.sha256은 삭제합니다.${inRepository ? ' 두 파일을 삭제한 변경을 commit해 주십시오.' : ''}`);
  if (style.settings.outputStyle !== OUTPUT_STYLE_NAME) console.log('기존 output style을 유지합니다. korean-style로 변경하려면 --activate를 붙여 다시 설치해야 합니다.');
  const effective = Object.assign({}, style.settings, ...local.map(x => x.settings));
  if (effective.disableAllHooks) console.log('disableAllHooks가 켜져 있습니다. 이 설정을 꺼야 hook이 실행됩니다.');
  if (effective.outputStyle !== style.settings.outputStyle) console.log('settings.local.json의 outputStyle이 프로젝트 설정보다 우선합니다.');
  /* Claude Code는 설정 파일의 `env`를 키마다 합치고 같은 키는 local 설정의 값을 씁니다. 따라서 여기서도 프로젝트 설정, local 설정 순서로 놓고 값이 있는 마지막 파일의 값을 봅니다. */
  const summary = [style.settings, ...local.map(x => x.settings)].map(s => s?.env?.[PROGRESS_SUMMARY_ENV]).filter(v => v !== undefined).at(-1);
  if (!isOffValue(summary)) console.log(`env의 ${PROGRESS_SUMMARY_ENV} 값이 요약을 끄는 값이 아니어서 server가 요약한 진행 보고가 화면에 나옵니다. Server가 요약한 문장은 skill과 검사기를 거치지 않습니다.`);
  if (args['dry-run']) { reportCommitHook(installCommitHook(root, true)); console.log('--dry-run: 파일을 쓰지 않았습니다.'); return; }

  mkdirSync(installDir, { recursive: true });
  if (backup && !existsSync(backup)) writeFileSync(backup, before, { flag: 'wx' });
  if (ownsRules) {
    writeFileSync(rulesTarget, rules);
    writeFileSync(hashTarget, hashRules(defaults) + '\n');
  } else {
    for (const path of [rulesTarget, hashTarget]) rmSync(path, { force: true });
  }
  const commitHook = installFiles(root);
  mkdirSync(dirname(settingsPath), { recursive: true });
  writeFileSync(settingsPath, JSON.stringify(style.settings, null, 2) + '\n');
  if (ignore.added) writeFileSync(ignorePath, ignore.text);
  if (include.added) writeFileSync(includePath, include.text);
  console.log(`설치했습니다. 새 hook: ${added.join(', ') || '없음'}`);
  if (!inRepository) console.log('Git repository가 아니어서 .gitignore와 .worktreeinclude를 수정하지 않았습니다. git init 후 다시 설치하면 설치 script가 필요한 항목을 추가합니다.');
  reportCommitHook(commitHook);
  console.log('설치한 프로젝트에서 Claude Code를 다시 시작해야 설치 내용이 적용됩니다. 그때부터 Claude는 session에서 처음 한국어를 쓰기 전에 korean-rewrite skill을 호출하고 한글이 많은 글은 korean-writer agent에게 맡깁니다.');
  if (autoUpdate) {
    const shared = ['.claude/settings.json', '.gitignore', ...(hasGit ? [WORKTREE_INCLUDE] : []), ...(ownsRules ? ['.korean-style/rules.md', '.korean-style/defaults.sha256'] : [])];
    console.log(`새 release는 자동으로 설치됩니다.${inRepository ? ` ${shared.join(', ')} 파일을 commit하면 이 repository를 clone한 다른 컴퓨터에서도 Claude Code를 열 때 이 도구가 자동으로 설치됩니다.` : ''}`);
    if (trackedFiles(root, INSTALLED_PATHS).length > 0) console.log('이 도구가 설치하는 파일을 Git이 추적하고 있어 자동 업데이트가 동작하지 않습니다. git rm -r --cached로 이 파일의 추적을 해제하고 commit해야 합니다.');
  }
  else console.log('자동 업데이트를 사용하지 않습니다. 새 release를 설치하려면 설치 명령을 다시 실행해야 합니다. 이때 --no-auto-update를 붙이지 않으면 자동 업데이트를 다시 사용하게 됩니다.');
  if (loadRules(rulesDocIn(installDir)).answerGate === 'rewrite') console.log('Claude Code 2.1.287 버전부터는 답변을 문단마다 확인한 뒤 표시합니다. 확인하지 않게 하려면 .korean-style/rules.md의 answer-gate 값을 off로 변경해야 합니다. 이 파일이 없으면 .korean-style/docs/defaults.md를 복사해 만듭니다.');
  const quoted = "'" + join(installDir, 'scripts/doctor.mjs').replaceAll("'", "'\\''") + "'";
  console.log(`점검: node ${quoted}`);
}

const invokedDirectly = isEntryPoint(import.meta.url);
if (invokedDirectly) {
  try { main(); } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 2; }
}
