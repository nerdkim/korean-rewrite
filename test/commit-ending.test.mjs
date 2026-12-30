/* Commit 메시지의 문장 끝을 `~함`으로 변경하는 `commit-ending`의 회귀 test입니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { autoReplace, blockingViolations, checkText } from '../scripts/lib/check.mjs';
import { loadRules, parseRuleBlock } from '../scripts/lib/rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES = loadRules(join(ROOT, 'docs', 'rules.md'));

const committed = (text, rules = RULES) => autoReplace(text, rules, 'commit').text;
const reported = (text, rules = RULES, target = 'commit') => checkText(text, rules, target).filter((v) => v.rule === 'commit-ending');

test('합니다체와 해요체 문장의 끝을 뜻에 맞는 명사형으로 변경한다', () => {
  for (const [from, want] of [
    ['설정 값을 수정했습니다.', '설정 값을 수정함.'], ['설정 값을 수정합니다', '설정 값을 수정함'], ['설정 값을 수정하였습니다.', '설정 값을 수정함.'], ['검사 시간이 감소했습니다.', '검사 시간이 감소함.'],
    ['값이 됩니다.', '값이 됨.'], ['값이 되었습니다.', '값이 됨.'], ['시간 초과가 원인입니다.', '시간 초과가 원인임.'], ['시간 초과가 원인이었습니다.', '시간 초과가 원인이었음.'], ['설정 파일이 아닙니다.', '설정 파일이 아님.'],
    ['오류가 발생하지 않습니다.', '오류가 발생하지 않음.'], ['검사하지 않았습니다.', '검사하지 않았음.'], ['담당자가 확인해야 합니다.', '담당자가 확인해야 함.'], ['설정할 수 있습니다.', '설정할 수 있음.'], ['이전 버전과 같습니다.', '이전 버전과 같음.'],
    /* 어간의 끝소리에 따라 명사형이 달라지는 말입니다. */
    ['값이 없으면 기본값을 씁니다.', '값이 없으면 기본값을 씀.'], ['표를 새로 만듭니다.', '표를 새로 만듦.'], ['이미지를 받습니다.', '이미지를 받음.'], ['값이 다릅니다.', '값이 다름.'], ['속도가 빠릅니다.', '속도가 빠름.'],
    ['재시도를 추가했어요.', '재시도를 추가함.'], ['원인은 설정이에요.', '원인은 설정임.'], ['설정할 수 있어요.', '설정할 수 있음.'],
    ['fix: 설정을 수정합니다', 'fix: 설정을 수정함'], ['재시도 추가(기본값은 3회입니다)', '재시도 추가(기본값은 3회임)'], ['**설정을 변경합니다.** 원인은 다음과 같습니다.', '**설정을 변경함.** 원인은 다음과 같음.'],
    ['- 재시도를 추가합니다.\n- 원인을 적었습니다', '- 재시도를 추가함.\n- 원인을 적었음'],
  ]) {
    assert.equal(committed(from), want);
    assert.deepEqual(reported(want), [], `변경한 문장은 다시 알리지 않습니다: ${want}`);
  }
});

test('`수정을 진행함`과 `수정 작업을 완료함`은 `수정함`으로 줄이고, 앞말이 명사를 꾸미면 줄이지 않는다', () => {
  for (const [from, want] of [
    ['수정을 진행했습니다.', '수정함.'], ['분석을 실시했습니다.', '분석함.'], ['업데이트를 수행했습니다.', '업데이트함.'], ['삭제 작업을 완료했습니다.', '삭제함.'], ['수정을 진행함.', '수정함.'], ['Refactoring을 진행했습니다.', 'Refactoring함.'],
    ['설정 파일을 정리하고 오래된 log 삭제 작업을 완료했습니다.', '설정 파일을 정리하고 오래된 log 삭제함.'], ['거래처 문의 확인을 완료했습니다.', '거래처 문의 확인함.'], ['fix: 설정 변경\n\n수정을 진행했습니다.', 'fix: 설정 변경\n\n수정함.'],
    /* `필요한 수정함`, `담당자의 검토함`, `모든 점검함`처럼 비문이 되는 문장입니다. */
    ['필요한 수정을 진행했습니다.', '필요한 수정을 진행함.'], ['담당자의 검토를 완료했습니다.', '담당자의 검토를 완료함.'], ['모든 점검을 완료했습니다.', '모든 점검을 완료함.'], ['전체적인 점검 작업을 완료했습니다.', '전체적인 점검 작업을 완료함.'],
    ['`config.json`의 수정을 진행했습니다.', '`config.json`의 수정을 진행함.'], ['Release 전에 필요한\n수정을 진행했습니다.', 'Release 전에 필요한\n수정을 진행함.'],
  ]) assert.equal(committed(from), want);
  /* 어미 없이 끝낸 제목에서는 `을 진행`을 삭제해 명사구로 씁니다. */
  for (const [from, want] of [
    ['안정성 개선을 진행', '안정성 개선'], ['fix: 설정 검증 작업 수행', 'fix: 설정 검증'], ['설정 검증을 실시했습니다.', '설정 검증함.'], ['효율화 작업을 수행했습니다.', '효율화함.'], ['Migration을 완료했습니다.', 'Migration함.'],
    ['필요한 수정을 진행', '필요한 수정을 진행'], ['회의를 진행', '회의를 진행'], ['개선을 진행률로 확인함', '개선을 진행률로 확인함'],
  ]) assert.equal(committed(from), want);
  /* `commit-phrases`에 적지 않은 말은 줄이지 않습니다. */
  assert.equal(committed('배포를 진행했습니다.', { ...RULES, messageReplaceRules: [] }), '배포를 진행함.');
});

test('제목과 본문을 합치지 않고, 뜻이 달라지게 줄이지도 않는다', () => {
  for (const text of [
    /* 제목 끝의 `변경`과 본문 첫머리의 `작업을 진행함`을 하나의 표현으로 찾아 두 줄을 합친 적이 있습니다. */
    'fix: 설정 변경\n\n작업 진행 상황을 표시함.', 'fix: 설정 변경\n\n작업을 완료함.', 'fix: 설정 변경\n작업을 진행함.',
    /* 표현 뒤에 다른 말이 이어집니다. */
    '검증 작업 수행 결과를 저장함', '변경 작업 수행 권한 검사 추가', '안정성 개선 작업 진행\n상황을 표시함.',
    /* `이전`과 `추가`가 작업을 꾸미거나 앞말이 명사를 꾸밉니다. */
    '이전 작업을 완료함.', '추가 작업을 진행함.', '이전 작업 진행', '단계적 이전을 완료함.', '점진적 개선을 진행함.',
    /* 앞말과 표현 사이에 코드나 인용한 말이 있습니다. */
    '설정 변경 `foo` 작업 진행', '설정 변경 "초기화" 작업을 완료함.',
  ]) assert.equal(committed(text), text);
  for (const [from, want] of [
    ['이전을 완료함.', '이전함.'], ['실적 분석을 완료함.', '실적 분석함.'], ['fix: 안정성 개선을 진행 (#12)', 'fix: 안정성 개선 (#12)'],
    ['- 안정성 개선 작업 진행\n- 설정 검증을 실시', '- 안정성 개선\n- 설정 검증'], ['fix: 안정성 개선 작업 진행\n\n본문을 추가함.', 'fix: 안정성 개선\n\n본문을 추가함.'],
  ]) assert.equal(committed(from), want);
});

test('요청하는 문장, 질문, 해라체 문장, 코드와 따옴표 안의 글, 주소, 공동 작성자 줄은 변경하지 않는다', () => {
  for (const text of [
    '확인해 주십시오.', '값을 확인했습니까?', 'Test를 추가했다.', '`설정을 변경합니다`라는 문구를 삭제함.', '사용자가 "저장했습니다"라고 적힌 화면을 봄.', '```\n저장했습니다.\n```', 'https://example.com/했습니다.',
    '값을 저장함.\n\nCo-authored-by: Kim <a@example.com>',
  ]) {
    assert.equal(committed(text), text);
    assert.deepEqual(reported(text), [], text);
  }
});

test('답변, PR과 issue에 올리는 글, 문서의 문장 끝은 `~함`으로 변경하지 않는다', () => {
  assert.equal(autoReplace('설정 값을 수정했습니다.', RULES, 'chat').text, '설정 값을 수정하였습니다.');
  assert.equal(autoReplace('설정 값을 수정했습니다.', RULES, 'post').text, '설정 값을 수정하였습니다.');
  assert.equal(autoReplace('설정 값을 수정했습니다.', RULES, 'doc').text, '설정 값을 수정했습니다.');
  for (const target of ['chat', 'post', 'doc']) assert.deepEqual(reported('설정 값을 수정했습니다.', RULES, target), [], target);
});

test('검사 명령은 합니다체나 해요체로 끝낸 문장을 경고로 알리고 몇 개인지 보여 준다', () => {
  const [hit, ...rest] = reported('fix: 재시도 추가\n\n설정 값을 수정했습니다. 원인은 시간 초과입니다.');
  assert.deepEqual(rest, []);
  assert.equal(hit.severity, 'warning');
  assert.equal(hit.line, 3);
  assert.match(hit.detail, /문장 끝을 "수정했습니다"에서 "수정함"으로 변경합니다\. 이런 문장이 2개입니다\./);
});

test('`~함`으로 끝낸 commit 메시지에는 명사형 종결을 줄이라고 알리지 않고 긴 문장은 알린다', () => {
  const body = '재시도 횟수를 제한함. 만료된 token을 삭제함. 설정 값을 확인함. 오류 기록을 추가함. 검사 시간을 단축함.';
  assert.deepEqual(checkText(body, RULES, 'commit').filter((v) => v.rule === 'nominalization'), []);
  assert.deepEqual(blockingViolations(checkText(body, RULES, 'commit')), []);
  const long = `${'설정 파일에서 읽은 재시도 횟수와 제한 시간을 확인하고 '.repeat(6)}오류를 기록함.`;
  assert.ok(checkText(long, RULES, 'commit').some((v) => v.rule === 'sentence-too-long'));
});

test('`commit-ending`의 값을 비우거나 키가 없는 이전 규칙 문서를 쓰면 합니다체를 유지한다', () => {
  const off = { ...RULES, commitEnding: '' };
  assert.equal(committed('설정 값을 수정했습니다.', off), '설정 값을 수정하였습니다.');
  assert.equal(committed('설정 값을 수정함.', off), '설정 값을 수정함.');
  assert.deepEqual(reported('설정 값을 수정했습니다.', off), []);
  const old = parseRuleBlock('message-replace-rules: work-expression\nwork-expressions: 고치다=수정하다');
  assert.equal(committed('설정 값을 고쳤습니다.', old), '설정 값을 수정했습니다.');
  assert.deepEqual(reported('설정 값을 고쳤습니다.', old), []);
});
