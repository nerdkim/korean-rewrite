/* 검사할 글의 종류입니다. `commit`은 commit 메시지이고 `post`는 PR과 issue에 올리는 글입니다. */
import { relative, resolve, sep } from 'node:path';

export const TARGETS = ['chat', 'doc', 'comment', 'commit', 'post'];

/* 사람이 직접 읽으므로 말투 규칙뿐 아니라 높임 표현 규칙도 걸리는 종류입니다. */
export const HUMAN_TARGETS = new Set(['chat']);

/* 한국어 산문이 들어 있어서 한국어 문법 규칙이 걸리는 종류입니다. */
export const KOREAN_TARGETS = new Set(['chat', 'doc', 'comment', 'commit', 'post']);

/* 답변, commit 메시지, PR과 issue에 올리는 글입니다. 이 글에서는 `message-replace-rules`에 적은 규칙으로도 낱말을 변경합니다. */
export const MESSAGE_TARGETS = new Set(['chat', 'commit', 'post']);

/* Glob을 정규 표현식으로 바꿉니다. */
export function globToRegExp(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          out += '(?:.*/)?';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else {
        out += '[^/]*';
      }
      continue;
    }
    out += /[.+^${}()|[\]\\?]/.test(c) ? `\\${c}` : c;
  }
  return new RegExp(`^${out}$`);
}

export function matchesAny(relPath, globs) {
  const p = relPath.split(sep).join('/');
  return globs.some((g) => globToRegExp(g).test(p));
}

/* 프로젝트 root directory를 기준으로 한 상대 경로입니다. */
export function toProjectRelative(filePath, projectRoot) {
  const rel = relative(projectRoot, resolve(filePath));
  if (rel.startsWith('..') || rel.length === 0) return null;
  return rel.split(sep).join('/');
}

/* 소스 파일로 볼 확장자입니다. */
const SOURCE_EXTENSIONS = [
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts',
  '.py', '.go', '.rs', '.java', '.kt', '.kts', '.swift', '.rb', '.php',
  '.c', '.h', '.cc', '.cpp', '.hpp', '.cs', '.sh', '.bash', '.zsh',
  '.sql', '.vue', '.svelte', '.dart', '.scala', '.ex', '.exs', '.lua',
];

export function isSourcePath(relPath) {
  return SOURCE_EXTENSIONS.some((ext) => relPath.toLowerCase().endsWith(ext));
}

export function isDocPath(relPath) {
  return /\.(?:md|mdx|markdown)$/i.test(relPath);
}

/* 규칙 문서의 `general-reader-globs`에 든 경로인지 봅니다. 이용자 공지처럼 일반 독자가 읽는 파일에는 IT 용어 표 규칙을 적용하지 않습니다. */
export function isGeneralReaderPath(relPath, rules) {
  const globs = rules.generalReaderGlobs ?? [];
  return typeof relPath === 'string' && globs.length > 0 && matchesAny(relPath, globs);
}

/* 경로를 보고 파일의 종류를 정합니다. 검사하지 않는 파일이면 null입니다. */
export function targetForPath(relPath, rules) {
  if (matchesAny(relPath, rules.skipGlobs)) return null;
  if (rules.docGlobs.length > 0 && matchesAny(relPath, rules.docGlobs)) return 'doc';
  if (rules.sourceGlobs.length > 0 && matchesAny(relPath, rules.sourceGlobs)) return 'comment';
  if (isDocPath(relPath)) return 'doc';
  if (isSourcePath(relPath)) return 'comment';
  return null;
}
