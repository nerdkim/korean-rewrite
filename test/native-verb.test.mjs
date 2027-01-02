/* `견주다`, `나쁘다`, `나빠지다`와 사건 낱말 뒤의 `나다`, `생기다`를 잡는 `native-verb` 규칙의 회귀 test입니다. 잡아야 할 문장과 잡으면 안 되는 문장을 함께 둡니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadRules, parseRuleBlock, RULE_FENCE } from '../scripts/lib/rules.mjs';
import { blockingViolations, checkText } from '../scripts/lib/check.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES = loadRules(join(ROOT, 'docs', 'rules.md'));

const caught = (text, rules = RULES, target = 'doc') => checkText(text, rules, target).filter((v) => v.rule === 'native-verb');

test('사건 낱말 바로 뒤에 쓴 `나다`, `생기다`의 활용형을 잡는다', () => {
  for (const text of [
    '비용이 나는 원인은 index가 없기 때문입니다.',
    '장애가 나고 30분 뒤에 복구했습니다.',
    '어제 사고가 났습니다.',
    '이 오류가 나지 않습니다.',
    '지연이 나면 알림을 보냅니다.',
    '오류가 난 곳을 찾았습니다.',
    '이 설정에서는 충돌이 납니다.',
    '실패가 생기며 재시도가 이어집니다.',
    '경고가 생깁니다.',
    'Data 손실이 생겼습니다.',
    '진행 중에 문제가 생기면 rollout을 멈춥니다.',
    '오류(timeout)가 났습니다.',
    '오류가 나다가 멈췄습니다.',
    '같은 오류가 나곤 했습니다.',
  ]) {
    assert.equal(caught(text).length, 1, text);
  }
});

test('사건 낱말과 동사 사이에 다른 말이 낀 문장도 잡는다', () => {
  for (const text of [
    '오류가 드물게 납니다.',
    '오류는 다른 지역에서 나지 않았습니다.',
    '이 요금은 적어도 지난달부터 계속 나고 있습니다.',
    '비용은 AWS 쪽에서 생깁니다.',
    '오류는 재시작해도 납니다.',
    '오류는 설정 때문에 납니다.',
  ]) {
    assert.equal(caught(text).length, 1, text);
  }
});

test('다른 주어의 절이 연결 어미나 `때문에`로 끝난 뒤에 나온 동사는 사건 낱말의 서술어로 보고 잡는다', () => {
  for (const text of [
    '비용은 조회 한 건이 커서 생깁니다.',
    '늘어난 비용은 보고서 query가 호출될 때마다 orders table 전체를 읽어서 생긴 것입니다.',
    '비용은 조회가 표 전체를 읽기 때문에 생긴 것입니다.',
    '비용은 요청이 적어도 생깁니다.',
  ]) {
    assert.equal(caught(text).length, 1, text);
  }
});

test('일어난다는 뜻이 아닌 `나다`, `나다`가 든 합성어, `비용이 들다`, `발생하다`는 잡지 않는다', () => {
  for (const text of [
    '두 결과는 차이가 납니다.',
    '회의에서 결론이 났습니다.',
    '시간이 나면 검토하겠습니다.',
    '오류가 나타나면 알림을 보냅니다.',
    '문제가 나오면 알려 주십시오.',
    '실행하면 오류 메시지가 나옵니다.',
    '이 작업에는 비용이 듭니다.',
    '지연이 끝나면 다시 시작합니다.',
    '문제가 드러나면 고칩니다.',
    '장애가 일어나면 알립니다.',
    '진행 중에 문제가 발생하면 rollout을 멈춥니다.',
    '이 오류가 발생하지 않습니다.',
  ]) {
    assert.deepEqual(caught(text), [], text);
  }
});

test('다른 주어의 서술어로 쓴 `나다`, `생기다`와 사건 낱말의 절이 끝난 뒤에 나온 `나다`는 잡지 않는다', () => {
  for (const text of [
    '오류가 있으면 시간이 나는 대로 고칩니다.',
    '문제는 차이가 난다는 점입니다.',
    '비용은 사용자가 생길 때마다 늘어납니다.',
    '경고는 결론이 났습니다.',
    '오류는 해결됐고 소리가 납니다.',
    '문제는 server가 느려서 화가 납니다.',
    '비용은 줄었지만, 시간이 나지 않습니다.',
  ]) {
    assert.deepEqual(caught(text), [], text);
  }
});

test('관형사 `이`, 받침 있는 음절 뒤의 `가`, 받침 없는 음절 뒤의 `이`는 다른 주어로 보지 않는다', () => {
  for (const text of ['오류가 이 경우에만 납니다.', '비용은 이 query에서 생깁니다.', '오류는 큰가 작은가에 따라 납니다.']) {
    assert.equal(caught(text).length, 1, text);
  }
  assert.deepEqual(caught('문제는 가까이 있는 차이가 납니다.'), []);
});

test('사건 낱말 앞에 한글이 붙은 낱말과 `에서`, `보고서`처럼 `서`로 끝나는 말을 잘못 다루지 않는다', () => {
  assert.deepEqual(caught('교통사고가 났습니다.'), []);
  assert.equal(caught('이 요금은 보고서 조회 두 개가 호출할 때마다 표 전체를 읽어서 생깁니다.').length, 1);
});

test('따옴표 안, 인라인 코드, 코드 블록에 옮겨 적은 문장은 잡지 않는다', () => {
  for (const text of ['사용자가 "오류가 났습니다"라고 적었습니다.', '`오류가 났습니다`를 고칩니다.', '아래 log를 봅니다.\n```\n오류가 났습니다\n```']) {
    assert.deepEqual(caught(text), [], text);
  }
});

test('`견주다`는 어디에서나 잡고 관용구 `어깨를 견주다`와 반려견 주인을 뜻하는 `견주`는 잡지 않는다', () => {
  for (const text of ['두 결과를 견주어 보면 차이가 큽니다.', '기존 방식과 견줘 30% 빠릅니다.', '두 parser를 견주었습니다.', '처리 시간을 견줄 수 없습니다.', '두 값을 견주다 보면 차이가 큽니다.', '두 값을 견주다가 멈췄습니다.', '두 값을 견주게 됩니다.', '두 값을 견주곤 했습니다.']) {
    assert.equal(caught(text).length, 1, text);
  }
  for (const text of ['두 회사는 이제 업계 1위와 어깨를 견줄 만합니다.', '견주는 산책할 때 목줄을 채워야 합니다.', '견주가 동의서를 냈습니다.', '두 parser를 비교했습니다.']) {
    assert.deepEqual(caught(text), [], text);
  }
});

test('관용구 `어깨를 견주다`는 `-고`, `-며`, `-었-`이 붙어도 잡지 않는다', () => {
  for (const text of ['두 회사는 어깨를 견주고 있습니다.', '두 회사는 어깨를 견주며 성장했습니다.', '두 회사는 어깨를 견주었습니다.', '두 회사는 어깨를 견줬습니다.']) {
    assert.deepEqual(caught(text), [], text);
  }
  assert.equal(caught('두 회사는 어깨를 견주고 두 제품은 처리 시간을 견줬습니다.').length, 1, '예외 구절 밖에서 다시 쓴 말은 잡아야 합니다');
});

test('기본형으로 적은 `손보다`, `셈하다`, `들여다보다`, `여쭤보다`, `여쭈다`, `먹히다`는 활용형을 모두 잡고 다른 뜻으로 쓴 말은 잡지 않는다', () => {
  for (const text of [
    '안내 문구를 손보았습니다.', '안내 문구를 손봐야 합니다.', '이자를 셈하는 방식이 다릅니다.', '계약서를 들여다보면 조항이 다릅니다.', '담당자에게 여쭤보겠습니다.', '거래처에 여쭙니다.', '변경한 설정이 먹히지 않습니다.', '승인 절차를 손보았습니다.',
  ]) assert.equal(caught(text).length, 1, text);
  for (const text of [
    '손을 보면서 설명했습니다.', '손보사에 문의했습니다.', '셈이 맞지 않습니다.', '현미경을 들여다보았습니다.', '토끼가 여우에게 잡아먹혔습니다.', '머리를 손보았습니다.', '정원을 손봤습니다.', '지붕을 손볼 예정입니다.', '자전거를 손보는 방법입니다.',
  ]) assert.deepEqual(caught(text), [], text);
});

test('여러 개 중에서 정한다는 뜻의 `고르다`는 활용형을 모두 잡고 일정하다는 뜻과 땅을 다듬는다는 뜻의 `고르다`, 다른 낱말인 `골라내다`, 관용구 `숨을 고르다`는 잡지 않는다', () => {
  for (const text of [
    '답변을 골랐습니다.', '사용자가 고른 option을 저장합니다.', '가까운 server를 골라서 연결합니다.', '어느 방식을 고를지 정합니다.', '둘 중 하나를 고르면 됩니다.',
  ]) {
    const found = caught(text);
    assert.equal(found.length, 1, text);
    assert.match(found[0].detail, /`선택하다`로 수정합니다/, text);
  }
  for (const text of [
    '업무를 고르게 나눕니다.', '지역별 응답률이 고르지 않습니다.', '모든 지점에서 고른 품질을 유지합니다.', '분포가 고른 편입니다.', '숨을 골랐습니다.', '땅을 고르는 작업입니다.', '밭을 고른 뒤 씨를 뿌립니다.', '오류 줄만 골라냅니다.', '고르곤졸라 피자를 주문했습니다.', '상처에서 고름이 나옵니다.', '경고를 수정했습니다.',
    'Model이 고른 성능을 보입니다.', '부하가 고른지 확인합니다.', '시장이 숨 고르기에 들어갔습니다.',
  ]) assert.deepEqual(caught(text), [], text);
});

test('평가나 비교 결과를 뭉뚱그린 `나쁘다`, `나빠지다`는 어디에서나 잡는다', () => {
  for (const text of [
    '나빠진 사례는 없었습니다.',
    '두 버전의 차이가 작아 나빠진 사례로 보지 않았습니다.',
    '응답 시간이 나빠졌습니다.',
    '성능이 나빠지면 rollback합니다.',
    '지표가 나빠질 수 있습니다.',
    '품질이 나빠졌는지 확인합니다.',
    '이 방식은 성능이 나쁩니다.',
    '나쁜 예를 고칩니다.',
    '결과가 나쁘지 않습니다.',
    '결과가 나빠서 다시 실행했습니다.',
    '지난 평가보다 결과가 나빴습니다.',
  ]) {
    assert.equal(caught(text).length, 1, text);
  }
  for (const target of ['chat', 'commit']) assert.equal(caught('나빠진 사례는 없었습니다.', RULES, target).length, 1, target);
});

test('`나쁘다`와 `나빠지다`를 잡으면 무엇이 어떻게 달라졌는지 밝혀 쓰라고 안내한다', () => {
  assert.match(caught('나빠진 사례는 없었습니다.')[0].detail, /"나빠진".*무엇이 어떻게 달라졌는지.*`저하되다`.*`악화되다`.*`낮아지다`/);
  assert.match(caught('이 방식은 성능이 나쁩니다.')[0].detail, /"나쁩니다".*무엇이 어떤 상태인지.*`품질이 낮다`/);
});

test('해롭다는 뜻이거나 건강, 기분, 날씨를 말하는 `나쁘다`, `나빠지다`와 대기질 등급 `나쁨`은 잡지 않는다', () => {
  for (const text of [
    '담배는 건강에 나쁩니다.',
    '몸에 나쁜 음식입니다.',
    '건강이 나빠졌습니다.',
    '기분이 나빠졌습니다.',
    '기분 나쁜 말을 들었습니다.',
    '날씨가 나쁘면 행사를 연기합니다.',
    '나쁜 짓을 했습니다.',
    '오늘 미세먼지 농도는 나쁨입니다.',
    '알림에 "나빠진 사례는 없었습니다"라고 적혀 있습니다.',
    '`나빠진 사례`라는 말을 고칩니다.',
  ]) {
    assert.deepEqual(caught(text), [], text);
  }
  assert.equal(caught('건강에 나쁜 습관을 들인 집단은 시험 결과도 나빴습니다.').length, 1, '예외 구절 밖에서 다시 쓴 말은 잡아야 합니다');
});

test('무엇이 어떻게 달라졌는지 밝힌 `저하되다`, `악화되다`, `낮아지다`는 잡지 않는다', () => {
  for (const text of ['품질이 저하된 사례는 없었습니다.', '연결 상태가 악화되었습니다.', '통과율이 90%에서 85%로 낮아졌습니다.']) {
    assert.deepEqual(caught(text), [], text);
  }
});

test('같은 글의 서로 다른 자리는 모두 보고하고 찾은 구절을 큰따옴표로 감싸 보여 준다', () => {
  const found = caught('오류가 났습니다. 다시 실행하자 장애가 생겼습니다.');
  assert.equal(found.length, 2);
  assert.match(found[0].detail, /"오류가 났습니다"/);
  assert.match(found[1].detail, /"장애가 생겼습니다"/);
  assert.match(found[0].detail, /`발생하다`로 수정합니다/);
  assert.match(caught('두 parser를 견주었습니다.')[0].detail, /"견주었습니다".*`비교하다`로 수정합니다/);
});

test('기본 규칙에서 `native-verb`는 경고이고 `review-rules`에 들어 있다', () => {
  assert.ok(RULES.advisoryRules.includes('native-verb'));
  assert.ok(RULES.reviewRules.includes('native-verb'));
  for (const target of ['doc', 'chat', 'commit']) {
    const found = caught('오류가 났습니다.', RULES, target);
    assert.equal(found.length, 1, target);
    assert.equal(found[0].severity, 'warning', target);
  }
});

test('`advisory-rules`에서 `native-verb`만 빼면 이 규칙만 오류가 되고 다른 경고 규칙은 경고로 남는다', () => {
  const strict = { ...RULES, advisoryRules: RULES.advisoryRules.filter((rule) => rule !== 'native-verb') };
  for (const target of ['doc', 'chat', 'commit']) {
    const found = checkText('오류가 났습니다. 응답이 되게 빠릅니다.', strict, target);
    assert.deepEqual(blockingViolations(found).map((v) => v.rule), ['native-verb'], target);
    assert.ok(found.some((v) => v.rule === 'colloquial' && v.severity === 'warning'), target);
  }
});

test('`advisory-rules`에서 `native-verb`를 뺀 규칙 문서로 검사기를 실행하면 `native-verb`에 걸리는 답변에서 실패한다', () => {
  const doc = readFileSync(join(ROOT, 'docs', 'rules.md'), 'utf-8');
  const strictDoc = doc.replace(/^(advisory-rules: .*), native-verb(?=,|$)/m, '$1');
  assert.notEqual(strictDoc, doc);
  const path = join(mkdtempSync(join(tmpdir(), 'korean-style-native-')), 'rules.md');
  writeFileSync(path, strictDoc, 'utf-8');
  const run = (rules, text) =>
    spawnSync('node', [join(ROOT, 'scripts', 'check-korean.mjs'), '--stdin', '--target', 'chat'], {
      input: text,
      encoding: 'utf-8',
      cwd: ROOT,
      env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT, KOREAN_STYLE_RULES: rules },
    });
  const failed = run(path, '비용이 나는 원인은 index가 없기 때문입니다.');
  assert.equal(failed.status, 1, failed.stdout);
  assert.match(failed.stdout, /\[native-verb\]/);
  assert.equal(run(path, '비용이 발생한 원인은 index가 없기 때문입니다.').status, 0);
  assert.equal(run(join(ROOT, 'docs', 'rules.md'), '비용이 나는 원인은 index가 없기 때문입니다.').status, 0);
});

test('사건 낱말은 `native-verb-subjects`로 정하고 값을 비우면 `@subject:`를 붙인 항목만 검사하지 않는다', () => {
  const block = (subjects) => parseRuleBlock(`advisory-rules:\nnative-verb-subjects: ${subjects}\nnative-verbs: @subject:났-=발생하다, 견줘-=비교하다`);
  assert.equal(caught('고장이 났습니다.', block('오류')).length, 0);
  assert.equal(caught('고장이 났습니다.', block('오류, 고장')).length, 1);
  assert.equal(caught('오류가 났습니다.', block('')).length, 0);
  assert.equal(caught('기존 방식과 견줘 빠릅니다.', block('')).length, 1);
});

test('`native-verb-subjects`와 `native-verbs` 키가 없는 예전 규칙 문서에서는 `native-verb`를 검사하지 않는다', () => {
  const old = parseRuleBlock('advisory-rules: colloquial\ncolloquial-words: 근데=그런데');
  assert.deepEqual(caught('오류가 났습니다. 두 결과를 견주어 보았습니다.', old), []);
});

test('하루를 뜻하는 명사 `날`은 `나다`의 활용형으로 잡지 않는다', () => {
  for (const text of ['오류가 다음 날 다시 발생했습니다.', '장애가 배포한 날 처음 보고되었습니다.', '비용은 날 단위로 계산됩니다.']) {
    for (const target of ['doc', 'chat']) assert.deepEqual(caught(text, RULES, target), [], `${target}: ${text}`);
  }
});

test('뒤에 `수`, `때`, `것`, `경우` 같은 말이 온 동사 `날`은 잡는다', () => {
  for (const text of ['오류가 날 수 있습니다.', '장애가 날 경우에는 알립니다.', '문제가 다시 날 때 알립니다.', '충돌이 날 것입니다.', '오류가 날\n수 있습니다.']) {
    assert.equal(caught(text).length, 1, JSON.stringify(text));
  }
});

test('`날` 뒤에 빈 줄이 있거나 다음 줄이 목록 표시로 시작하거나 뒤 어절이 없으면 동사로 보지 않는다', () => {
  for (const text of ['오류가 날\n\n수 있습니다.', '오류가 날\n- 수 있습니다.', '오류가 날']) {
    assert.deepEqual(caught(text), [], JSON.stringify(text));
  }
});

test('`native-verb-noun-forms`나 `native-verb-bound-nouns`가 비었거나 없으면 `날`을 늘 동사로 본다', () => {
  const block = new RegExp('```' + RULE_FENCE + '\\n([\\s\\S]*?)```', 'u').exec(readFileSync(join(ROOT, 'docs', 'rules.md'), 'utf-8'))[1];
  const emptied = (keys) => parseRuleBlock(keys.reduce((body, key) => body.replace(new RegExp(`^${key}:.*$`, 'mu'), `${key}:`), block));
  for (const keys of [['native-verb-noun-forms', 'native-verb-bound-nouns'], ['native-verb-noun-forms'], ['native-verb-bound-nouns']]) {
    assert.equal(caught('오류가 다음 날 다시 발생했습니다.', emptied(keys)).length, 1, keys.join(', '));
  }
  const old = parseRuleBlock(block.replace(/^native-verb-(?:noun-forms|bound-nouns):.*\n/gmu, ''));
  assert.equal(caught('오류가 다음 날 다시 발생했습니다.', old).length, 1);
  assert.equal(caught('오류가 날 수 있습니다.', old).length, 1);
});
