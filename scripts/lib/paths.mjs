/* 프로젝트 root directory와 규칙 문서를 찾습니다. */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/* 이 도구를 설치하면 프로젝트 안에 생기는 directory입니다. */
export const INSTALLED_DIR = '.korean-style';

/* 이 도구를 설치한 directory에서 읽을 규칙 문서를 찾습니다. 사용자가 만든 `rules.md`가 있으면 그 문서를 쓰고, 없으면 함께 설치한 기본 규칙을 씁니다. 둘 다 없으면 null을 돌려줍니다. */
export function rulesDocIn(dir) {
  return [join(dir, 'rules.md'), join(dir, 'docs', 'defaults.md')].find((path) => existsSync(path)) ?? null;
}

/* 프로젝트 root directory를 찾습니다. */
export function projectRoot() {
  const named = process.env.CLAUDE_PROJECT_DIR;
  if (typeof named === 'string' && named.length > 0) return resolve(named);
  const here = dirname(fileURLToPath(import.meta.url));
  const twoUp = resolve(here, '..', '..');
  /* 설치 directory 안에 있으면 한 단계 더 올라갑니다. */
  return twoUp.split(sep).pop() === INSTALLED_DIR ? resolve(twoUp, '..') : twoUp;
}

/* 이 도구의 root directory입니다. */
export function toolRoot() {
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, '..', '..');
}

/* 이 검사기의 기본 규칙 문서입니다. 설치한 프로젝트에서는 이름이 `defaults.md`이고 이 도구의 repository에서는 `rules.md`입니다. */
function defaultRulesDoc() {
  return ['defaults.md', 'rules.md'].map((name) => join(toolRoot(), 'docs', name)).find((path) => existsSync(path)) ?? null;
}

/* Argument로 받은 module을 명령줄에서 직접 실행했는지 봅니다. */
export function isEntryPoint(metaUrl) {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  const self = fileURLToPath(metaUrl);
  try {
    return realpathSync(entry) === realpathSync(self);
  } catch {
    return resolve(entry) === self;
  }
}

/*
 * 규칙 문서의 경로입니다. `KOREAN_STYLE_RULES` 환경 변수에 경로가 있으면 그 문서를 씁니다.
 * 환경 변수가 없으면 프로젝트에 설치한 `.korean-style/`, 이 script를 설치한 directory, 프로젝트의 `docs/rules.md` 순서로 찾습니다. 앞의 두 directory에서는 `rules.md`를 먼저 찾고 없으면 기본 규칙(`docs/defaults.md`)을 씁니다.
 * Hook이 프로젝트 밖에 설치한 script를 실행하면 프로젝트에 규칙 문서가 없을 수 있습니다. 그래서 이 script를 설치한 directory에서 두 번째로 찾습니다.
 */
export function rulesDocPath(root = projectRoot()) {
  const named = process.env.KOREAN_STYLE_RULES;
  if (typeof named === 'string' && named.length > 0) {
    return isAbsolute(named) ? named : join(root, named);
  }
  return rulesDocIn(join(root, INSTALLED_DIR)) ?? rulesDocIn(toolRoot()) ?? join(root, 'docs', 'rules.md');
}

/* 이 도구의 hook을 등록한 프로젝트의 root directory인지 봅니다. */
function registersHooks(dir) {
  try {
    return readFileSync(join(dir, '.claude', 'settings.json'), 'utf-8').includes(`${INSTALLED_DIR}/scripts/hooks/`);
  } catch {
    return false;
  }
}

/*
 * `dir`이 `root` 아래의 하위 프로젝트 안에 있으면 그 하위 프로젝트의 root directory와 규칙 문서의 경로를 돌려줍니다.
 * `.korean-style/`에 규칙 문서가 있거나 `.claude/settings.json`에 이 도구의 hook이 등록된 directory를 하위 프로젝트로 봅니다. Session 프로젝트 안에 만든 Git worktree나 monorepo의 package가 여기에 해당합니다.
 * `dir`부터 `root` 바로 아래 directory까지 한 단계씩 올라가며 가장 가까운 하위 프로젝트를 찾습니다.
 * 기본 규칙을 사용하는 프로젝트를 새로 clone하면 설정 파일만 있고 규칙 문서는 없습니다. 이때는 실행 중인 검사기의 기본 규칙을 돌려줍니다.
 * 찾지 못했거나 `KOREAN_STYLE_RULES` 환경 변수로 규칙 문서를 정했으면 null을 돌려줍니다.
 */
export function nestedProject(dir, root = projectRoot()) {
  const named = process.env.KOREAN_STYLE_RULES;
  if (typeof named === 'string' && named.length > 0) return null;
  const top = resolve(root);
  for (let at = resolve(dir); ; at = dirname(at)) {
    const rel = relative(top, at);
    if (rel.length === 0 || rel.startsWith('..') || isAbsolute(rel)) return null;
    const doc = rulesDocIn(join(at, INSTALLED_DIR)) ?? (registersHooks(at) ? defaultRulesDoc() : null);
    if (doc !== null) return { root: at, doc };
  }
}

/* 보고에 쓸 규칙 문서의 짧은 경로입니다. */
export function rulesDocLabel(root = projectRoot()) {
  const full = rulesDocPath(root);
  return full.startsWith(root) ? full.slice(root.length + 1) : full;
}
