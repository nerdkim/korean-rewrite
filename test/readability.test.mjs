/* 한 번 읽어서는 알기 어려운 문장과 문단을 찾는 규칙의 회귀 test입니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkText } from '../scripts/lib/check.mjs';
import { loadRules } from '../scripts/lib/rules.mjs';
import { figureCount } from '../scripts/lib/rules/readability.mjs';

const RULES = loadRules(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'rules.md'));
const NAMES = ['inline-formula', 'figure-crowding', 'long-parenthesis', 'label-paragraph'];
const caught = (text, rules = RULES, target = 'chat') => checkText(text, rules, target).filter((v) => NAMES.includes(v.rule));
const names = (text, rules) => [...new Set(caught(text, rules).map((v) => v.rule))].sort();

test('날짜, 시각, 버전, 조항 번호, 출처 번호는 결과 수치로 계산하지 않고 범위로 쓴 수치는 하나로 계산한다', () => {
  for (const [text, want] of [
    ['2026-11-08에 측정했습니다.', 0], ['11월 8일 오전 9시 30분에 시작했습니다.', 0], ['v2.1.310에서 확인했습니다.', 0], ['제39조의7에 따릅니다.', 0], ['PR #71을 merge했습니다.', 0],
    ['응답률은 두 배로 올랐습니다[120][37: 12쪽].', 0], ['짧은 글의 응답률은 4.8%였습니다[120].', 1],
    ['응답 시간은 6.5~8초입니다.', 1], ['요청 1,200건 가운데 3건이 실패했습니다.', 2], ['비용은 $1.60에서 $0.40으로 줄었습니다.', 2],
  ]) assert.equal(figureCount(text), want, text);
});

test('수치를 넷 이상 쓴 문장을 경고로 알린다', () => {
  const crowded = '상품 목록은 평소 220건이지만 행사 때 900건까지 늘고 처리 시간은 40초에서 310초로 늘었습니다.';
  const found = caught(crowded);
  assert.deepEqual(found.map((v) => v.rule), ['figure-crowding']);
  assert.equal(found[0].severity, 'warning');
  assert.match(found[0].detail, /수치가 4개로 기준 3개보다 많습니다/);
  for (const text of [
    '요청 1,200건 가운데 3건이 실패했습니다.',
    '11월 8일 오전 9시 30분부터 12월 1일 오전 10시까지 v2.1.310으로 측정했습니다.',
    '변경 내용은 https://example.com/a/1/b/2/c/3/d/4 문서에 있습니다.',
  ]) assert.deepEqual(names(text), [], text);
});

test('문장에 넣은 계산식은 알리고 크기와 기간을 적은 표기는 알리지 않는다', () => {
  assert.ok(names('창고 임대료는 12평 x 30일 x $4 = $1,440입니다.').includes('inline-formula'));
  assert.deepEqual(names('절감액은 ($0.40 + $0.10) x 24를 뺀 값입니다.'), ['inline-formula']);
  for (const text of ['화면 크기는 1920 x 1080입니다.', '사진을 3 x 3 배열로 놓았습니다.', '기간은 11월 1일 - 11월 8일입니다.']) assert.deepEqual(names(text), [], text);
});

test('여러 항목을 몰아넣은 긴 괄호는 알리고 짧은 근거와 link 주소는 알리지 않는다', () => {
  assert.deepEqual(
    names('안내문 다섯 줄(교환 접수 방법과 처리 기간, 반품 비용의 부담 기준, 주말 상담 시간 변경, 회원 등급별 할인 기준과 적용 시점)을 수정했습니다.'),
    ['long-parenthesis'],
  );
  for (const text of [
    '회사는 이 보험에 가입하거나 준비금을 적립해야 합니다(개인정보 보호법 제39조의7).',
    '자세한 내용은 [설정 안내](https://example.com/docs/very/long/path/to/the/configuration/guide/page.html)에 있습니다.',
  ]) assert.deepEqual(names(text), [], text);
});

test('이름표 뒤에 여러 문장을 이어 쓴 문단은 알리고 한 문장으로 쓴 항목과 문서의 frontmatter는 알리지 않는다', () => {
  const found = caught('원인: 행사 시작 시각에 주문이 몰렸습니다. 재고 확인이 늦어져 결제가 지연됐습니다.');
  assert.deepEqual(found.map((v) => v.rule), ['label-paragraph']);
  assert.match(found[0].detail, /"원인"/);
  assert.deepEqual(names('- **영향 범위:** 결제가 지연됐습니다. 환불은 정상입니다.'), ['label-paragraph']);
  for (const text of [
    '일시: 11월 8일 오전 9시',
    '- **영향 범위:** 결제가 5분 동안 지연됐습니다.',
    '행사 시작 시각에 주문이 몰려 결제가 지연됐습니다. 현재는 정상입니다.',
  ]) assert.deepEqual(names(text), [], text);
  const page = '---\nname: sample\ndescription: 예시 문서입니다. 설정 구간의 설명입니다.\n---\n\n본문입니다.\n';
  assert.deepEqual(caught(page, RULES, 'doc'), []);
});

test('문서에서 굵은 글씨로 이름을 단 목록 항목은 이름표 문단으로 알리지 않는다', () => {
  const item = '- **영향 범위:** 결제가 지연됐습니다. 환불은 정상입니다.';
  assert.deepEqual(caught(item, RULES, 'doc'), []);
  assert.deepEqual(caught(`1. ${item.slice(2)}`, RULES, 'doc'), []);
  assert.deepEqual(caught('원인: 주문이 몰렸습니다. 재고 확인이 늦어졌습니다.', RULES, 'doc').map((v) => v.rule), ['label-paragraph']);
});

test('번호를 붙이고 굵은 글씨로 이름을 단 절차는 답변에서도 이름표 문단으로 알리지 않는다', () => {
  assert.deepEqual(names('1. **전원 분리:** 전원 cable을 뽑습니다. 1분 동안 기다립니다.'), []);
  assert.deepEqual(names('1. 전원 분리: 전원 cable을 뽑습니다. 1분 동안 기다립니다.'), ['label-paragraph']);
});

test('규칙 문서의 기준값을 0으로 정하면 검사하지 않는다', () => {
  const off = { ...RULES, maxFiguresPerSentence: 0, maxParenthesisChars: 0, maxLabelSentences: 0 };
  assert.deepEqual(names('원인: 평소 220건이던 주문이 900건으로 늘었습니다. 처리 시간은 40초에서 310초로 늘고 12평 x $4 = $48입니다.', off), []);
});
