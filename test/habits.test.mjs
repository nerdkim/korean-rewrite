/* 답변 끝에 습관처럼 붙이는 인사와 조건을 붙인 제안을 찾는 규칙의 test입니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadRules, parseRuleBlock } from '../scripts/lib/rules.mjs';
import { blockingViolations, checkText, checkToolCall } from '../scripts/lib/check.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES = loadRules(join(ROOT, 'docs', 'rules.md'));
const HABITS = ['filler', 'offer'];
const habits = (text, target = 'chat') => checkText(text, RULES, target).filter((v) => HABITS.includes(v.rule));

test('답변에 붙인 인사와 머리말은 말투와 관계없이 오류로 잡는다', () => {
  for (const text of [
    '설정을 바꿨습니다. 도움이 되었기를 바랍니다.',
    '설정을 바꿨습니다. 도움이 되셨으면 좋겠습니다.',
    '설정을 바꿨습니다. 궁금한 점이 있으면 언제든지 물어봐 주십시오.',
    '설정을 바꿨습니다. 더 궁금한 점은 언제든 말씀해 주십시오.',
    '기꺼이 도와드리겠습니다. 설정을 바꿨습니다.',
  ]) {
    const found = habits(text);
    assert.deepEqual(found.map((v) => v.rule), ['filler'], text);
    assert.equal(found[0].severity, 'error', text);
  }
  const haeyo = checkText('설정을 바꿨어요. 도움이 됐으면 좋겠어요.', parseRuleBlock('register: 해요체\nfiller-phrases: 도움이 됐으면 좋겠\n'), 'chat');
  assert.deepEqual(haeyo.map((v) => v.rule), ['filler'], '앞부분만 적은 표현은 해요체도 잡습니다');
});

test('조건 표현 뒤에 해 주겠다는 끝맺음이 오는 제안은 오류로 잡고 그 줄을 알린다', () => {
  for (const text of [
    '원하시면 test 코드도 작성해 드리겠습니다.',
    '필요하시면 설정 파일도 바꿔 드릴게요.',
    'Error log를 보내 주시면 원인을 찾아 드릴 수 있습니다.',
    '원하시면 지금 deploy해 드릴까요?',
  ]) {
    assert.deepEqual(habits(text).map((v) => v.rule), ['offer'], text);
  }
  const found = habits('원인은 설정 값입니다.\n\n값을 고쳤습니다.\n\nDockerfile을 보여 주시면 어디가 큰지 짚어 드릴 수 있습니다.');
  assert.equal(found.length, 1);
  assert.equal(found[0].line, 5);
  assert.match(found[0].detail, /주시면 어디가 큰지 짚어 드릴 수 있/);
});

test('사용자가 할 일을 알리는 조건문과 조건 없는 문장은 잡지 않는다', () => {
  for (const text of [
    '필요하면 `--force`를 붙여 다시 실행해 주십시오.',
    '원하시면 다음 명령으로 결과를 확인할 수 있습니다.',
    '알려 주시면 반영하겠습니다.',
    '작업을 마쳤습니다. 결과를 정리해 드리겠습니다.',
    '지금 deploy해 드릴까요?',
    '이 변경이 응답 속도를 높이는 데 도움이 되었습니다.',
    '이 명령은 언제든지 다시 실행할 수 있습니다.',
    'Timeout이 30초가 아니라 3초로 설정되어 있었습니다.',
  ]) {
    assert.deepEqual(habits(text), [], text);
  }
});

test('조건을 붙인 제안이 마지막 문단이 아닌 곳에 있으면 부탁받은 글의 일부로 보고 잡지 않는다', () => {
  for (const text of [
    '회의실 예약을 승인해 주시면 참석자에게 일정을 안내해 드리겠습니다.\n\n감사합니다.\n\n총무팀 드림',
    '1. 휠체어를 이용하시는 분은 안내 창구로 연락해 주시면 입장을 도와드리겠습니다.\n\n이용에 불편을 드려 죄송합니다.',
  ]) {
    assert.deepEqual(habits(text), [], text);
  }
  assert.deepEqual(habits('안내문을 작성했습니다.\n\n원하시면 영어로도 작성해 드리겠습니다.\n').map((v) => [v.rule, v.line]), [['offer', 3]]);
});

test('따옴표, 코드 블록, 도구에 넘기는 글, 답변이 아닌 글에서는 찾지 않는다', () => {
  assert.deepEqual(habits('사용자는 "도움이 되었기를 바랍니다"라는 문장을 지워 달라고 했습니다.'), []);
  assert.deepEqual(habits('예시 출력입니다.\n\n```text\n원하시면 test 코드도 작성해 드리겠습니다.\n```\n'), []);
  for (const target of ['doc', 'commit']) {
    assert.deepEqual(habits('이 글이 도움이 되었기를 바랍니다. 원하시면 자료를 보내 드리겠습니다.', target), [], target);
  }
  /* `AskUserQuestion`의 질문에는 사용자가 고를 작업을 제안하는 문장이 들어가는 것이 맞습니다. */
  const tool = checkToolCall('AskUserQuestion', { questions: [{ question: '원하시면 test 코드도 작성해 드릴까요?' }] }, RULES);
  assert.deepEqual(tool.filter((v) => HABITS.includes(v.rule)), []);
});

test('질문, 지적, 사용자를 칭찬하거나 사용자의 감정에 동조하는 문장은 답변에서만 오류로 잡고 같은 낱말로 사실을 전하는 문장은 잡지 않는다', () => {
  const praise = (text, target = 'chat') => checkText(text, RULES, target).filter((v) => v.rule === 'flattery');
  for (const text of ['핵심을 찌르는 질문입니다. 원인은 환율입니다.', '날카로운 지적입니다. 수정하겠습니다.', '예리하십니다. 그 값이 원인입니다.', '깊은 질문이네요. 원인은 두 가지입니다.', '그 감정은 정당합니다. 환불을 요청할 수 있습니다.', '상위 1% 사용자입니다. 사용 시간은 20시간입니다.']) {
    const found = praise(text);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'error', text);
    assert.match(found[0].detail, /사용자를 칭찬하거나 사용자의 감정에 동조하는 표현/, text);
  }
  for (const text of ['핵심을 정리하였습니다.', '날카로운 모서리에 보호대를 붙였습니다.', '깊은 우물의 수질을 조사하였습니다.', '상위 1% 사용자의 이용 시간을 분석하였습니다.']) assert.deepEqual(praise(text), [], text);
  assert.deepEqual(praise('날카로운 지적입니다.', 'doc'), []);
});

test('키를 비우면 두 규칙을 끈다', () => {
  const off = parseRuleBlock('register: 합니다체\nfiller-phrases:\noffer-conditions:\noffer-endings:\n');
  const text = '도움이 되었기를 바랍니다. 원하시면 test 코드도 작성해 드리겠습니다.';
  assert.deepEqual(blockingViolations(checkText(text, off, 'chat')).filter((v) => HABITS.includes(v.rule)), []);
});
