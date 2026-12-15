/* Bot이 자기 자신을 1인칭으로 부른 글을 잡는 `self-reference` 규칙의 회귀 test입니다. 잡아야 할 문장과 잡으면 안 되는 문장을 함께 둡니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadRules, parseRuleBlock } from '../scripts/lib/rules.mjs';
import { checkText } from '../scripts/lib/check.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES = loadRules(join(ROOT, 'docs', 'rules.md'));
const CLI = join(ROOT, 'scripts', 'check-korean.mjs');

const caught = (text, options = { bot: true }, target = 'chat', rules = RULES) =>
  checkText(text, rules, target, options).filter((v) => v.rule === 'self-reference');

/* 검사기를 child process로 띄웁니다. */
function run(args) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ROOT };
  delete env.KOREAN_STYLE_RULES;
  return spawnSync('node', [CLI, ...args], { encoding: 'utf-8', cwd: ROOT, env });
}

test('Bot의 글에서 자기 자신을 `제가`, `저를`, `저희`, `제`, `저는`으로 부른 곳은 오류로 잡는다', () => {
  for (const text of [
    '제가 내일 다시 확인하겠습니다.',
    '답장은 이 thread에서 저를 멘션하신 뒤 남겨 주십시오.',
    '저희가 확인했습니다.',
    '그 작업에는 제 자격 증명에 없는 권한이 필요합니다.',
    '저는 배포 봇입니다.',
  ]) {
    const found = caught(text);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'error', text);
  }
});

test('한 글의 서로 다른 자리에 쓴 1인칭은 모두 잡는다', () => {
  assert.equal(caught('제가 확인했습니다. 저도 같은 결과를 봤습니다.').length, 2);
});

test('Bot의 글로 표시하지 않은 글에서는 잡지 않는다', () => {
  assert.deepEqual(caught('제가 다시 확인하겠습니다.', {}), []);
  assert.deepEqual(caught('제가 다시 확인하겠습니다.', {}, 'doc'), []);
});

test('다른 낱말에 든 `제가`, `제1조`, 1인칭이 아닌 `제 역할`, 따옴표 안의 인용, 인라인 코드는 잡지 않는다', () => {
  for (const text of [
    '문제가 있어 저장소 설정을 확인했습니다.',
    '제1조와 제2조를 읽었습니다.',
    '캐시가 제 역할을 하지 못했습니다. 작업은 제 시간에 끝났습니다.',
    '담당자님이 "제가 처리하겠습니다"라고 하셨습니다.',
    '`@배포봇`을 멘션해 말씀해 주십시오.',
    '`저를` 같은 말은 쓰지 않습니다.',
  ]) {
    assert.deepEqual(caught(text), [], text);
  }
});

test('Bot의 글이면 코드 블록 안에 쓴 1인칭도 잡는다', () => {
  const found = caught('보낼 답장입니다.\n```\n제가 다시 확인하겠습니다.\n```');
  assert.equal(found.length, 1);
  assert.equal(found[0].line, 3);
});

test('`bot-self-words`와 `bot-self-possessive`를 모두 비우면 bot의 글에서도 잡지 않는다', () => {
  const block = (words, possessive) => parseRuleBlock(`bot-self-words: ${words}\nbot-self-possessive: ${possessive}`);
  const text = '제가 확인했습니다. 제 자격 증명으로 접속했습니다.';
  assert.deepEqual(caught(text, { bot: true }, 'chat', block('', '')), []);
  assert.equal(caught(text, { bot: true }, 'chat', block('제가', '')).length, 1);
  assert.equal(caught(text, { bot: true }, 'chat', block('', '제')).length, 1);
});

test('명령줄에서 `--bot`을 주면 `self-reference`를 보고하고 종료 코드 1로 끝나며 빼면 보고하지 않는다', () => {
  const withBot = run(['--bot', '--target', 'chat', '--text', '제가 확인하겠습니다.']);
  assert.equal(withBot.status, 1, withBot.stdout);
  assert.match(withBot.stdout, /\[self-reference\]/u);
  const without = run(['--target', 'chat', '--text', '제가 확인하겠습니다.']);
  assert.doesNotMatch(without.stdout, /self-reference/u);
});

test('`--file`로 검사할 때도 `--bot`을 주면 `self-reference`를 적용한다', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'korean-style-self-')), 'reply.md');
  writeFileSync(path, '제가 내일 다시 확인하겠습니다.\n', 'utf-8');
  const withBot = run(['--bot', '--file', path]);
  assert.equal(withBot.status, 1, withBot.stdout);
  assert.match(withBot.stdout, /\[self-reference\] 1줄/u);
  const without = run(['--file', path]);
  assert.equal(without.status, 0, without.stdout);
  assert.doesNotMatch(without.stdout, /self-reference/u);
});
