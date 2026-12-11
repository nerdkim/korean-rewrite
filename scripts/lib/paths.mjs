/* 프로젝트 root directory와 규칙 문서를 찾습니다. */
import { existsSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/* 이 도구를 설치하면 프로젝트 안에 생기는 directory입니다. */
export const INSTALLED_DIR = '.korean-style';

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
 * 환경 변수가 없으면 프로젝트의 `.korean-style/rules.md`, 이 script와 함께 설치한 `rules.md`, 프로젝트의 `docs/rules.md` 순서로 찾습니다.
 * Hook이 프로젝트 밖에 설치한 script를 실행하면 프로젝트에 규칙 문서가 없을 수 있습니다. 그래서 script와 함께 설치한 규칙 문서를 두 번째로 찾습니다.
 */
export function rulesDocPath(root = projectRoot()) {
  const named = process.env.KOREAN_STYLE_RULES;
  if (typeof named === 'string' && named.length > 0) {
    return isAbsolute(named) ? named : join(root, named);
  }
  const installed = join(root, INSTALLED_DIR, 'rules.md');
  if (existsSync(installed)) return installed;
  const bundled = join(toolRoot(), 'rules.md');
  if (existsSync(bundled)) return bundled;
  return join(root, 'docs', 'rules.md');
}

/*
 * `dir`이 `root` 아래에서 규칙 문서를 따로 둔 프로젝트에 들어 있으면 그 프로젝트의 root directory와 규칙 문서를 돌려줍니다.
 * Git worktree나 monorepo의 package처럼 session 프로젝트 안에 있으면서 `.korean-style/rules.md`를 따로 둔 directory가 여기에 해당합니다.
 * `dir`부터 한 단계씩 올라가며 `.korean-style/rules.md`가 있는 가장 가까운 directory를 찾고 `root` 바로 아래 directory까지만 봅니다.
 * 찾지 못했거나 `KOREAN_STYLE_RULES` 환경 변수로 규칙 문서를 정했으면 null을 돌려줍니다.
 */
export function nestedProject(dir, root = projectRoot()) {
  const named = process.env.KOREAN_STYLE_RULES;
  if (typeof named === 'string' && named.length > 0) return null;
  const top = resolve(root);
  for (let at = resolve(dir); ; at = dirname(at)) {
    const rel = relative(top, at);
    if (rel.length === 0 || rel.startsWith('..') || isAbsolute(rel)) return null;
    const doc = join(at, INSTALLED_DIR, 'rules.md');
    if (existsSync(doc)) return { root: at, doc };
  }
}

/* 보고에 쓸 규칙 문서의 짧은 경로입니다. */
export function rulesDocLabel(root = projectRoot()) {
  const full = rulesDocPath(root);
  return full.startsWith(root) ? full.slice(root.length + 1) : full;
}
