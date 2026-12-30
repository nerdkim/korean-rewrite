#!/usr/bin/env node
/* Git이 실행하는 commit-msg hook입니다. */
import { readFileSync, writeFileSync } from 'node:fs';
import { isEntryPoint, projectRoot, rulesDocPath } from '../lib/paths.mjs';
import { loadRules } from '../lib/rules.mjs';
import { autoReplace, checkText, formatViolations, blockingViolations } from '../lib/check.mjs';
import { changeLabel } from '../lib/replace.mjs';
import { writeOut } from '../lib/output.mjs';

const PROJECT_ROOT = projectRoot();
const RULES_DOC = rulesDocPath(PROJECT_ROOT);

/* 메시지 파일에서 `#`으로 시작하는 줄을 빼고 메시지만 남깁니다. */
export function messageBody(raw) {
  return raw
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .join('\n')
    .trim();
}

function main() {
  const path = process.argv[2];
  /* Argument로 메시지 파일을 받지 못했으면 git이 실행한 것이 아닙니다. */
  if (path === undefined) process.exit(0);

  let raw;
  try {
    raw = readFileSync(path, 'utf-8');
  } catch {
    process.exit(0);
  }

  if (messageBody(raw).length === 0) process.exit(0);

  const rules = loadRules(RULES_DOC);
  /* 정해진 낱말과 문장 끝은 commit을 멈추지 않고 메시지 파일에서 바로 변경합니다. `#`으로 시작하는 줄은 Git이 삭제하는 안내이므로 변경하지 않습니다. */
  const comments = raw.split('\n').filter((line) => line.startsWith('#')).join('\n');
  const fixed = autoReplace(raw, rules, 'commit', { before: comments });
  if (fixed.changes.length > 0) {
    writeFileSync(path, fixed.text);
    writeOut(`Commit 메시지의 낱말과 문장 끝을 규칙 문서에 정한 대로 변경했습니다(${fixed.changes.map(changeLabel).join(', ')}).\n`, 2);
  }
  const body = messageBody(fixed.text);
  const violations = blockingViolations(checkText(body, rules, 'commit'));
  if (violations.length === 0) process.exit(0);

  writeOut(`${formatViolations(violations, rules, 'commit 메시지')}\n`, 2);
  writeOut('메시지를 수정해 다시 commit해 주십시오.\n', 2);
  process.exit(1);
}

/* 직접 실행할 때만 동작합니다. */
const invokedDirectly = isEntryPoint(import.meta.url);
if (invokedDirectly) {
  try {
    main();
  } catch {
    /* 예외가 발생하면 통과시킵니다. */
    process.exit(0);
  }
}
