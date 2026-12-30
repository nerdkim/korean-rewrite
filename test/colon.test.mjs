/* 이름표나 문장 뒤에 붙인 콜론을 찾고 줄 끝의 콜론을 치환하는 동작의 회귀 test입니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { answerOptions, autoReplace, checkText, checkToolCall } from '../scripts/lib/check.mjs';
import { loadRules, parseRuleBlock } from '../scripts/lib/rules.mjs';

const RULES = loadRules(join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'rules.md'));
const colons = (text, target = 'chat', options = {}, rules = RULES) => checkText(text, rules, target, options).filter((v) => v.rule === 'colon');
const replaced = (text, target = 'chat', options = {}) => autoReplace(text, RULES, target, options).text;

test('이름표나 문장 뒤에 콜론을 쓴 줄을 오류로 알린다', () => {
  /* 첫 문장은 사용자가 콜론을 쓰지 못하게 해 달라며 보여 준 답변입니다. */
  for (const text of [
    '- 새 오류 규칙: IT 용어의 한글 음차, 달러로 쓴 금액, `-하기`로 끝나는 제목을 차단합니다.',
    '검증: 통과',
    '**원인:** Cache가 비었습니다.',
    '**원인**: Cache가 비었습니다.',
    '1. 준비: 설정 파일을 복사합니다.',
    '## 결과: 전체 통과',
    '| 항목 | 내용 |\n| --- | --- |\n| 담당 | 결제팀: 배포 확인 |',
    'PR #88: 로그인 오류 수정',
    '원인：cache가 비었습니다.',
    '원인:cache가 비었습니다.',
    '다음 항목을 확인해 주십시오:\n\n- 설정 파일',
  ]) {
    for (const target of ['chat', 'doc', 'commit']) {
      const found = colons(text, target);
      assert.equal(found.length, 1, `${target}: ${text}`);
      assert.equal(found[0].severity, 'error', `${target}: ${text}`);
    }
  }
});

test('이름표, 문장, 제목, 목록 앞의 이름표에 맞는 수정 방법을 안내하고 한 줄에 든 이름표는 한 번에 모두 알린다', () => {
  assert.match(colons('검증: 통과')[0].detail, /"검증" 뒤에 콜론을 썼습니다.*콜론 없이 문장으로 씁니다/);
  assert.match(colons('다음 항목을 확인해 주십시오: 설정과 권한')[0].detail, /마침표로 끝내고/);
  for (const text of ['## 남은 작업:', '## 결과: 전체 통과']) assert.match(colons(text, 'doc')[0].detail, /제목은 콜론 없이 명사구로 씁니다/, text);
  assert.match(colons('**수정한 파일:**\n\n- `a.mjs`', 'doc')[0].detail, /"수정한 파일" 뒤에 콜론을 썼습니다\. 목록 앞의 이름표에서는 콜론만 삭제하고/);
  const both = colons('원인: cache가 비었습니다. 절감액 계산: 4대입니다.');
  assert.equal(both.length, 1);
  assert.match(both[0].detail, /"원인", "절감액 계산" 뒤에/);
  assert.match(colons('설정 항목(예: `timeout`)을 확인합니다.')[0].detail, /"예" 뒤에/);
});

test('시각, 쪽수, 주소처럼 표기에 원래 들어가는 콜론과 코드, 따옴표 안, 인용한 글, frontmatter, 한글이 없는 줄의 콜론은 알리지 않는다', () => {
  for (const text of [
    '회의는 14:30에 시작합니다.',
    '화면 비율은 16:9입니다. 섞는 비율은 3 : 2입니다.',
    '근거는 보고서에 있습니다[1: 5쪽].',
    '학회지 12(3): 45-67에 실린 논문입니다.',
    '주소는 https://example.com:8080/docs입니다. Image는 example/app:1.2를 사용합니다.',
    '`timeout: 30`을 추가합니다.',
    '설정 예시입니다.\n\n```yaml\nname: 검사\n```',
    '> 원인: 다른 사람이 쓴 글입니다.',
    '사용자가 "원인: cache"라고 적었습니다.',
    '근거는 각주에 있습니다[^1].\n\n[^1]: 보고서 5쪽입니다.',
    '[문서]: https://example.com/docs "설명서"',
    '`std::vector`와 std::map을 비교했습니다.',
    '완료 표시인 :tada:를 삭제했습니다.',
    '---\nname: 검사기\ndescription: 문서를 검사합니다.\n---\n\n본문입니다.',
    'Status: ok',
  ]) {
    for (const target of ['chat', 'doc']) assert.deepEqual(colons(text, target), [], `${target}: ${text}`);
  }
});

test('Commit 제목의 종류 이름과 본문 끝의 trailer, 주석에서 한글 없이 쓴 이름표는 알리지 않고 그 외 이름표는 알린다', () => {
  for (const text of ['fix: 설정 파일을 읽지 못하는 오류 수정', 'feat(hook)!: 검사 시점 변경', 'fix: 오류 수정\n\n오류를 수정했습니다.\n\nReviewed-by: 홍길동']) assert.deepEqual(colons(text, 'commit'), [], text);
  assert.deepEqual(colons('fix: 오류 수정\n\n검증: test를 실행했습니다.', 'commit').map((v) => v.line), [3]);
  const source = (comment) => `/* ${comment} */\nconst name = '이름: 값';\n`;
  assert.deepEqual(colons(source('TODO: 다시 확인합니다.'), 'comment', { path: 'src/a.js' }), []);
  assert.equal(colons(source('주의: 순서를 변경하지 않습니다.'), 'comment', { path: 'src/a.js' }).length, 1);
});

test('`colon-exempt`에 적은 이름표는 뒤에 값만 있으면 통과시키고 마침표로 끝난 문장이 있으면 알린다', () => {
  for (const text of ['일시: 1월 8일 14:00', '- 장소: 본사 3층 회의실', '**문의:** 총무팀(내선 1234)', '수신: 전 직원']) assert.deepEqual(colons(text), [], text);
  for (const text of ['문의: 총무팀으로 연락해 주십시오.', '문의: 총무팀으로 연락해 주십시오. 내선 번호는 1234입니다.', '**장소:** 본사 3층에서 진행합니다. (변경 가능)']) assert.equal(colons(text).length, 1, text);
  /* 메일 제목은 마침표 없이 문장으로 쓰기도 합니다. 이런 제목을 오류로 잡은 적이 있습니다. */
  for (const text of ['**제목: [요금 변경 안내] 3월 1일부터 이용 요금이 12만 원으로 변경됩니다**', '제목: 1월에도 물건을 보낼까요?']) assert.deepEqual(colons(text), [], text);
});

test('`colon-exempt`의 값을 비우면 예외 없이 검사하고 키가 없으면 검사하지 않으며, `advisory-rules`에 `colon`을 적으면 경고로 알린다', () => {
  assert.equal(colons('일시: 1월 8일 14:00', 'doc', {}, parseRuleBlock('colon-exempt:')).length, 1);
  /* 이 키가 생기기 전에 설치한 규칙 문서에서는 콜론을 검사하지 않습니다. */
  assert.deepEqual(colons('검증: 통과', 'doc', {}, parseRuleBlock('register: 합니다체')), []);
  assert.equal(colons('검증: 통과', 'doc', {}, parseRuleBlock('colon-exempt:\nadvisory-rules: colon'))[0].severity, 'warning');
});

test('사용자가 요청에 콜론을 붙여 쓴 이름표, 글을 다듬어 달라는 요청에 대한 답변, 일반 독자용 글에 쓴 콜론은 알리지 않는다', () => {
  const asked = (text, request) => colons(text, 'chat', answerOptions(request, RULES));
  assert.deepEqual(asked('결론: 추가 구매를 권장합니다.', '아래 형식으로 답해 줘.\n결론: \n사유: '), []);
  assert.equal(asked('담당: 결제팀', '아래 형식으로 답해 줘.\n결론: \n사유: ').length, 1);
  assert.deepEqual(asked('준비물: 신분증', '이 문장을 다듬어 줘'), []);
  assert.deepEqual(asked('준비물: 신분증', '점검 공지를 써 줘'), []);
  assert.deepEqual(colons('<!-- korean-style: general-reader -->\n준비물: 신분증', 'doc'), []);
});

test('사용자에게 보내는 질문의 콜론은 알리고 agent에게 주는 prompt의 콜론은 알리지 않는다', () => {
  const found = (name, input, target) => checkToolCall(name, input, RULES, target).filter((v) => v.rule === 'colon').length;
  assert.equal(found('AskUserQuestion', { questions: [{ question: '선택: 어느 방식으로 진행할까요?' }] }, 'chat'), 1);
  assert.equal(found('Agent', { prompt: '독자: 개발팀\n꼭 담을 내용: 변경한 규칙입니다.' }, 'doc'), 0);
});

test('답변, commit 메시지, PR과 issue에 올리는 글에서 줄 끝의 콜론은 문장 뒤이면 마침표로 치환하고 이름표 뒤이면 삭제한다', () => {
  for (const [from, want] of [
    ['다음 항목을 확인해 주십시오:\n\n- 설정 파일', '다음 항목을 확인해 주십시오.\n\n- 설정 파일'],
    ['**수정한 파일:**\n\n- `a.mjs`', '**수정한 파일**\n\n- `a.mjs`'],
    ['### 남은 작업:\n\nPR을 merge합니다.', '### 남은 작업\n\nPR을 merge합니다.'],
  ]) {
    assert.equal(replaced(from), want);
    assert.equal(replaced(from, 'post'), want);
    /* Commit 메시지에서는 문장 끝도 `~함`으로 변경합니다. */
    assert.equal(replaced(from, 'commit'), want.replace('merge합니다.', 'merge함.'));
    assert.equal(replaced(from, 'doc'), from, '문서는 치환하지 않습니다');
  }
  for (const text of ['검증: 통과', '회의는 14:30에 시작합니다.', '```\n목록:\n```', '`설정:`']) assert.equal(replaced(text), text, text);
  assert.equal(replaced('준비물:\n- 신분증', 'chat', { request: '이 글을 다듬어 줘' }), '준비물:\n- 신분증');
});
