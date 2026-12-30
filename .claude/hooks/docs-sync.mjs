#!/usr/bin/env node
/*
 * 이 repository에서 동작을 바꾼 요청을 마칠 때 README와 문서를 확인하게 하는 Stop hook입니다.
 * 설치 script는 이 파일을 다른 프로젝트에 복사하지 않습니다.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { isAbsolute, join } from 'node:path';

/* 바꾸면 문서도 확인해야 하는 경로입니다. `/`로 끝나면 그 directory 아래의 파일을 모두 가리킵니다. */
const BEHAVIOR_PATHS = ['scripts/', 'skill/', 'agents/', 'output-styles/', 'plugin/', 'package.json', 'test/fixtures/eval/'];

/* 규칙 문서는 규칙 블록이 바뀌었을 때만 동작을 바꾼 것으로 봅니다. */
const RULES_DOC = 'docs/rules.md';

/* 동작을 바꾼 뒤 확인할 문서입니다. */
const DOCS = [
  'README.md',
  'docs/usage.md',
  'docs/how-it-works.md',
  'docs/rules.md',
  'docs/limits.md',
  'docs/writing.md',
  'docs/examples.md',
  'CLAUDE.md',
  '.claude/agents/korean-reviewer.md',
];

/* 이미 문서 확인을 요구한 변경의 hash를 적어 두는 파일입니다. `.git` 아래에 둡니다. */
const STATE_FILE = 'korean-rewrite-docs-sync';

/* Commit이 하나도 없는 repository에서 비교 기준으로 쓰는 빈 tree입니다. */
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}

const lines = (out) => (out ?? '').split('\n').filter((line) => line.length > 0);

const ruleBlock = (doc) => /```korean-style-rules\n([\s\S]*?)```/.exec(doc ?? '')?.[1] ?? '';

function readOr(path, fallback) {
  try {
    return readFileSync(path);
  } catch {
    return fallback;
  }
}

/* Push하지 않은 변경의 기준 commit입니다. Upstream이 없으면 HEAD를 씁니다. */
function baseOf(top) {
  const merged = git(top, ['merge-base', 'HEAD', '@{upstream}']);
  if (merged !== null) return merged.trim();
  const head = git(top, ['rev-parse', '--verify', '--quiet', 'HEAD']);
  return head === null ? EMPTY_TREE : head.trim();
}

const isBehavior = (path) => BEHAVIOR_PATHS.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p));

/* 기준 commit 뒤에 동작을 바꾼 파일, 이미 고친 문서, 변경 내용의 hash를 돌려줍니다. */
function behaviorChange(top) {
  const base = baseOf(top);
  const tracked = git(top, ['diff', '--name-only', base, '--']);
  if (tracked === null) return null;
  const untracked = lines(git(top, ['ls-files', '--others', '--exclude-standard']));
  const changed = [...new Set([...lines(tracked), ...untracked])].sort();

  const hash = createHash('sha256');
  const files = changed.filter(isBehavior);
  for (const file of files) hash.update(file).update('\0').update(readOr(join(top, file), '')).update('\0');
  const labels = files.map((file) => `\`${file}\``);
  if (changed.includes(RULES_DOC)) {
    const now = ruleBlock(readOr(join(top, RULES_DOC), '').toString());
    if (now !== ruleBlock(git(top, ['show', `${base}:${RULES_DOC}`]))) {
      labels.push(`\`${RULES_DOC}\`의 규칙 블록`);
      hash.update(RULES_DOC).update('\0').update(now);
    }
  }
  if (labels.length === 0) return null;
  return { labels, touched: DOCS.filter((doc) => changed.includes(doc)), hash: hash.digest('hex') };
}

function message({ labels, touched }) {
  const list = (items) => items.join(', ');
  const docs = list(DOCS.map((doc) => `\`${doc}\``));
  const done = touched.length === 0
    ? 'Push하지 않은 변경에서 아직 수정한 문서는 없습니다.'
    : `Push하지 않은 변경에서 이미 수정한 문서(${list(touched.map((doc) => `\`${doc}\``))})가 있습니다.`;
  return [
    `아직 push하지 않은 변경에 동작에 영향을 주는 파일(${list(labels)})이 있습니다.`,
    `요청을 마치기 전에 문서(${docs})에서 이 변경과 관련된 설명을 찾아 지금 동작과 맞는지 확인하십시오.`,
    '맞지 않는 설명은 수정한 뒤 `npm run gate`로 확인하십시오.',
    done,
    '최종 답변에는 수정한 문서를 적고, 수정할 곳이 없었으면 그 이유를 한 문장으로 적으십시오.',
    '이 hook은 같은 변경에는 이 안내를 다시 보내지 않습니다.',
  ].join(' ');
}

function run() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf-8'));
  } catch {
    return;
  }
  /* 어떤 Stop hook이든 이미 Claude에게 작업을 이어 가게 했으면 문서 확인을 요구하지 않습니다. */
  if (input.stop_hook_active === true) return;

  const cwd = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const top = git(cwd, ['rev-parse', '--show-toplevel'])?.trim();
  if (!top) return;
  const change = behaviorChange(top);
  if (change === null) return;

  const where = git(top, ['rev-parse', '--git-path', STATE_FILE])?.trim();
  if (!where) return;
  const state = isAbsolute(where) ? where : join(top, where);
  if (readOr(state, '').toString().trim() === change.hash) return;
  /* 상태를 적지 못하면 요청마다 같은 안내를 보내게 되므로 요구하지 않습니다. */
  try {
    writeFileSync(state, `${change.hash}\n`);
  } catch {
    return;
  }
  process.stdout.write(JSON.stringify({ decision: 'block', reason: message(change) }));
}

run();
