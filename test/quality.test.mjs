import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules, parseRuleBlock } from '../scripts/lib/rules.mjs';
import { checkText, blockingViolations } from '../scripts/lib/check.mjs';
import { targetForPath } from '../scripts/lib/targets.mjs';
import { answersOf, assessAnswer, contamination, environmentOf, formatSummary, removeSessionLogs, summarize } from '../scripts/eval-korean.mjs';
import { inParallel } from '../scripts/lib/eval.mjs';

const rulesPath = fileURLToPath(new URL('../docs/rules.md', import.meta.url));
const rules = loadRules(rulesPath);

/* korean-rewrite skill의 파일을 읽는 함수, 참고 파일 이름 목록, SKILL.md와 참고 파일을 이어 붙인 본문을 돌려주는 함수입니다. */
const skillFile = (rel) => readFileSync(new URL(`../skill/korean-rewrite/${rel}`, import.meta.url), 'utf8');
const REFERENCE_FILES = readdirSync(new URL('../skill/korean-rewrite/references/', import.meta.url)).sort();
const skillWithReferences = () => ['SKILL.md', ...REFERENCE_FILES.map((name) => `references/${name}`)].map(skillFile).join('\n');

const natural = [
  '책을 가지고 있습니다.',
  '예전에는 서울에 살았었습니다.',
  '디스크에서 자리를 차지하는 파일입니다.',
  '하지만, 오랜 수행을 통해 마음을 다스렸습니다.',
  '이 방법은 요청이 성공하는 것을 보장하지 않습니다.',
];
for (const text of natural) test(`문맥을 봐야 판단할 수 있는 표현에는 경고만 하고 차단하지 않는다(${text})`, () => {
  const findings = checkText(text, rules);
  assert.ok(findings.some(v => v.severity === 'warning'), '경고는 남깁니다');
  assert.equal(blockingViolations(findings).length, 0);
});

test('실제 표기 오류와 이중피동은 계속 오류로 보고한다', () => {
  assert.ok(blockingViolations(checkText('작업이 완료됬습니다.', rules)).some(v => v.rule === 'known-typo'));
  assert.equal(blockingViolations(checkText('작업이 완료됐습니다.', rules)).length, 0);
  assert.ok(blockingViolations(checkText('결과가 보여집니다.', rules)).some(v => v.rule === 'double-passive'));
});

test('영어를 낱말 단위로 옮겨 만든 말은 답변, 문서, commit 메시지에서 오류로 보고하고 풀어 쓴 말과 굳은 말, 코드나 따옴표로 감싼 말은 답변에서 보고하지 않는다', () => {
  /* 이 도구를 설치한 프로젝트에서 Claude가 skill을 호출한 뒤 `untracked`를 `미추적`으로 옮겨 썼습니다. 사용자는 Claude가 `비멱등`이라고 쓴 답변을 보았다고 알려 왔습니다. */
  for (const target of ['chat', 'doc', 'commit']) {
    for (const text of ['비멱등 요청은 다시 보내면 안 됩니다.', 'POST는 비멱등이라 재시도하지 않습니다.', 'main checkout의 미추적 file 2개를 지웠습니다.']) {
      assert.ok(blockingViolations(checkText(text, rules, target)).some(v => v.rule === 'calque'), `${target}: ${text}`);
    }
  }
  for (const text of [
    '멱등하지 않은 요청은 다시 보내면 안 됩니다.',
    '멱등성 키를 확인해야 합니다.',
    '추적하지 않는 파일 2개가 남았습니다.',
    '비동기 호출과 비활성화 버튼을 고쳤습니다.',
    "'비멱등'이라는 말은 사전에 없습니다.",
    '`미추적` 대신 추적하지 않는 파일이라고 씁니다.',
    '사용자가 보낸 로그입니다.\n\n```text\n비멱등 요청은 재시도하지 않습니다.\n```',
  ]) {
    assert.ok(!checkText(text, rules).some(v => v.rule === 'calque'), text);
  }
});

test('`묶음 commit`은 답변, 문서, commit 메시지에서 오류로 보고하고 `묶음` 바로 뒤에 `commit`이 오지 않는 문장과 따옴표나 코드로 감싼 말은 보고하지 않는다', () => {
  /* 첫 문장은 사용자가 이상하다고 알려 온 진행 보고에 든 문장의 뒷부분입니다. */
  for (const target of ['chat', 'doc', 'commit']) {
    for (const text of ['CPU 수와 묶음 commit이 있는지 확인합니다.', '수정 사항을 묶음 commit으로 올렸습니다.']) {
      assert.ok(blockingViolations(checkText(text, rules, target)).some(v => v.rule === 'calque'), `${target}: ${text}`);
    }
  }
  for (const text of [
    '변경 사항을 세 묶음으로 나눠 commit했습니다.',
    '묶음 상품과 묶음 배송을 지원합니다.',
    '사용자가 "묶음 commit"이라고 적었습니다.',
    '`묶음 commit` 대신 여러 변경을 합친 commit이라고 씁니다.',
  ]) {
    assert.ok(!checkText(text, rules).some(v => v.rule === 'calque'), text);
  }
});

test('항목을 새로 넣는 일을 `더하다`로 쓴 문장은 경고로 알리고 다른 뜻으로 쓴 `더하다`는 알리지 않는다', () => {
  /* 첫 문장은 사용자가 알려 온 답변과 같은 꼴로 만든 문장입니다. 나머지 세 문장은 Claude가 이 도구를 설치한 프로젝트에서 쓰거나 이 repository의 지침에 쓴 문장입니다. */
  for (const text of [
    '검색 대상에 사내 위키 저장소(docs/wiki)를 더하면 장애 대응 절차까지 답할 수 있습니다.',
    '같은 방식으로 회귀 테스트 두 개를 더합니다.',
    '이제 이 동작을 검증하는 test를 더하겠습니다.',
    '동작을 바꾸면 회귀 테스트를 더하고 `npm run gate`를 통과시킵니다.',
  ]) {
    const found = checkText(text, rules);
    assert.ok(found.some(v => v.rule === 'literal-verb' && v.severity === 'warning'), text);
    assert.equal(blockingViolations(found).length, 0, text);
  }
  for (const text of [
    '상품 가격에 배송비를 더하면 총액이 됩니다.',
    '답변 24개의 길이를 모두 더하면 19,271자입니다.',
    '공통 규칙에 더해 호칭 규칙도 검사합니다.',
    '밀도 규칙이 한도에 더하는 여유입니다.',
    '3주택 이상은 20%p를 더하고 키에는 3cm를 더합니다.',
    '접미사는 앞말에 뜻을 더합니다.',
    '이번 분기 목표를 더하면 열 개입니다.',
    '실행을 한 번 더하면 결과가 바뀝니다.',
    '물에 열을 더하면 끓습니다.',
    '회귀 테스트를 추가하고 사내 위키 저장소를 추가할지 정해 주십시오.',
  ]) {
    assert.ok(!checkText(text, rules).some(v => v.rule === 'literal-verb'), text);
  }
});

test('영어를 낱말 단위로 옮긴 `반랙`, `응답 모양`, `바깥 접속`은 차단하고 `코드 밖에서`, `어떤 모양으로`, run을 옮긴 `돌다`, test를 옮긴 `시험`은 경고로 알린다', () => {
  /* 사용자는 Claude가 `반랙`과 `코드 밖에서 만든`을 쓴 답변을 보았다고 알려 왔습니다. 아래 문장은 같은 말을 넣어 새로 만든 문장입니다. `응답 모양`은 이 도구를 설치한 프로젝트에서 받은 답변에 여러 번 나왔습니다. */
  for (const target of ['chat', 'doc']) {
    for (const text of ['반랙 하나에 서버 네 대를 넣었습니다.', '공개 sample key로 응답 모양을 확인했습니다.', '바깥 접속을 켜고 다시 확인했습니다.']) {
      assert.ok(blockingViolations(checkText(text, rules, target)).some(v => v.rule === 'calque'), `${target}: ${text}`);
    }
  }
  const found = checkText('코드 밖에서 만든 보안 그룹을 어떤 모양으로 정리할지 정해야 합니다.', rules, 'chat');
  assert.deepEqual(found.filter(v => v.rule === 'translationese').map(v => v.severity), ['warning', 'warning']);
  assert.equal(blockingViolations(found).length, 0);
  /* 이 도구를 설치한 프로젝트에서 받은 답변에는 run을 옮긴 `돌다`와 test를 옮긴 `시험`도 여러 번 나왔습니다. */
  for (const text of ['PR #25의 check가 돌고 있습니다.', '지금 prod 배포가 돕니다.', '문서만 바뀌어 deploy는 돌지 않습니다.', '시험용 APK를 올렸습니다.']) {
    const warned = checkText(text, rules, 'chat');
    assert.ok(warned.some(v => v.rule === 'translationese' && v.severity === 'warning'), text);
    assert.equal(blockingViolations(warned).length, 0, text);
  }
  for (const text of [
    'half-rack 하나에 서버 네 대를 넣었습니다.',
    '코드가 아니라 사용자가 직접 만든 보안 그룹을 어떤 순서로 정리할지 정해야 합니다.',
    '공개 sample key로 응답 형식을 확인했습니다.',
    '함수 밖에서 선언한 변수는 모듈이 처음 읽힐 때 만들어집니다.',
    '버튼을 둥근 모양으로 바꿨습니다.',
    '빌드와 테스트를 돌려 확인합니다.',
    'check가 실행 중이고 deploy는 실행되지 않습니다.',
    '테스트용 APK와 외부 접속 주소를 올렸습니다.',
  ]) {
    assert.ok(!checkText(text, rules, 'chat').some(v => v.rule === 'calque' || v.rule === 'translationese'), text);
  }
});

test('효과, 성능, 비용 같은 지표를 `재다`로 쓴 문장은 경고로 알리고 도구로 재는 길이와 시간, `재검토`나 `더하기`처럼 글자만 겹치는 낱말은 알리지 않는다', () => {
  /* 사용자는 Claude가 지표를 `재다`로 쓴 답변을 보았다고 알려 왔습니다. 아래 문장은 같은 꼴로 새로 만든 문장입니다. */
  for (const text of ['캐시를 켠 효과는 재지 않았습니다.', '이번 배포의 성능을 잴 방법이 없습니다.', '트래픽은 다음 주에 재 보겠습니다.']) {
    const found = checkText(text, rules, 'chat');
    assert.ok(found.some(v => v.rule === 'literal-verb' && v.severity === 'warning'), text);
    assert.equal(blockingViolations(found).length, 0, text);
  }
  for (const text of ['빌드 시간을 쟀습니다.', '글자 폭을 재서 맞췄습니다.', '캐시를 켠 효과는 측정하지 않았습니다.', '비용을 재검토했습니다.', '재고를 확인했습니다.', '이 저장소는 더하기 기능을 제공합니다.', '테스트는 더할 나위 없이 잘 짜였습니다.']) {
    assert.ok(!checkText(text, rules, 'chat').some(v => v.rule === 'literal-verb'), text);
  }
});

test('함수나 도구를 실행하게 하는 일을 `부르다`로 쓴 문장은 경고로 알리고 이름을 붙이는 `부르다`와 `불러오다`는 알리지 않는다', () => {
  /* 첫 문장은 사용자가 `부르고`가 아니라 `호출하고`에 가깝다고 지적한 진행 보고입니다. 나머지 문장은 같은 꼴로 새로 만든 문장입니다. 문장마다 경고에 나와야 할 목적어를 함께 적습니다. */
  for (const [text, object] of [
    ['korean-rewrite skill을 부르고 repository의 최근 변경을 확인하겠습니다.', 'skill'],
    ['Skill을 부릅니다.', 'Skill'],
    ['이 함수를 다시 불렀습니다.', '함수'],
    ['Subagent 두 개를 불러 검토합니다.', 'Subagent'],
    ['함수들을 차례로 부릅니다.', '함수'],
    ['이 skill(korean-rewrite)을 먼저 부릅니다.', 'skill'],
    ['이 agent는 skill을 부릅니다.', 'skill'],
  ]) {
    const found = checkText(text, rules, 'chat');
    const hits = found.filter(v => v.rule === 'literal-verb');
    assert.deepEqual(hits.map(v => v.severity), ['warning'], text);
    assert.ok(hits[0].detail.startsWith(`목적어 ${JSON.stringify(object)} 뒤에`), `${text}\n${hits[0].detail}`);
    assert.ok(hits[0].detail.endsWith('실행한다는 뜻이면 `호출하다`로 수정합니다.'), hits[0].detail);
    assert.equal(blockingViolations(found).length, 0, text);
  }
  for (const text of [
    'Skill을 호출하고 변경 사항을 확인하겠습니다.',
    '이 agent를 검토 agent라고 부릅니다.',
    '도구를 부르는 이름이 여러 가지입니다.',
    '설정에서 plugin을 불러온 뒤 실행합니다.',
    '이 도구는 새 사용자를 불러들입니다.',
    'API 변경이 논란을 불러일으켰습니다.',
    '함수를 고칩니다. 담당자를 부릅니다.',
    '함수를 확인하려고 담당자를 불렀습니다.',
    '`useragent`를 확인하고 노래를 부릅니다.',
    'useragent를 부릅니다.',
  ]) {
    assert.ok(!checkText(text, rules, 'chat').some(v => v.rule === 'literal-verb'), text);
  }
});

test('`승인을 묻다`는 경고로 알리고 승인 여부를 묻거나 승인을 요청하는 문장은 알리지 않는다', () => {
  /* 사용자는 이 도구를 설치한 다른 환경에서 Claude가 쓴 문단을 보여 주며 말이 이상하다고 알려 왔습니다. 경고가 나와야 하는 세 문장 가운데 첫 문장은 그 문단의 첫 문장이고 나머지 두 문장은 `묻다`의 다른 활용형으로 새로 만든 문장입니다. */
  for (const text of ['미리 계산하지 못한 unit이 있으면 승인을 묻습니다.', '관리자에게 승인을 물었습니다.', '승인을 물어보고 배포합니다.']) {
    const found = checkText(text, rules, 'chat');
    assert.ok(found.some(v => v.rule === 'translationese' && v.severity === 'warning'), text);
    assert.equal(blockingViolations(found).length, 0, text);
  }
  for (const text of ['배포 전에 승인을 요청합니다.', '승인을 요청할지 묻습니다.', '배포하기 전에 승인 여부를 묻습니다.', '사용자에게 승인할지 묻습니다.', '장애 원인을 묻고 책임은 묻지 않습니다.', '승인은 물론 배포까지 마쳤습니다.']) {
    assert.ok(!checkText(text, rules, 'chat').some(v => v.rule === 'translationese'), text);
  }
});

test('허가나 승인을 요청하면서 여부만 답해 달라고 쓴 문장은 경고로 보고하고, 직접 요청하는 문장과 승인 여부를 알려 주겠다는 문장은 보고하지 않는다', () => {
  /* 사용자는 항목 두 개를 쉼표로 이은 뒤 `허가 여부를 답해 주십시오`로 끝낸 답변을 보여 주며 문장이 이상하다고 알려 왔습니다. 무엇을 허가해야 하는지 밝혀 직접 요청하는 문장이 맞습니다. */
  for (const text of ['계정 발급, 방화벽 규칙의 허가 여부를 답해 주십시오.', '관리자 권한의 허가 여부를 알려 주십시오.', '예산 증액의 승인 여부를 답변해 주시기 바랍니다.']) {
    const found = checkText(text, rules, 'chat');
    assert.ok(found.some(v => v.rule === 'translationese' && v.severity === 'warning' && v.detail.includes('직접 요청합니다')), text);
    assert.equal(blockingViolations(found).length, 0, text);
  }
  for (const text of ['계정 발급 및 방화벽 규칙 변경을 허가해 주십시오.', '승인 여부를 알려 드리겠습니다.', '승인 여부를 회신해 주시기 바랍니다.', '승인 여부를 알려 주는 기능을 추가했습니다.', '진행 여부를 결정해 주십시오.']) {
    assert.ok(!checkText(text, rules, 'chat').some(v => v.rule === 'translationese'), text);
  }
});

test('제목이나 항목 이름이 `왜` 하나뿐인 줄은 경고로 알리고 다른 말이 붙은 제목과 문장 속 `왜`는 알리지 않는다', () => {
  /* 사용자는 Claude가 영어 `Why`를 `왜`로 옮긴 제목을 자주 쓴다고 알려 왔습니다. 팀이 정한 PR template에 이런 제목이 들어 있을 수도 있어서 검사기는 오류로 차단하지 않고 경고로만 알립니다. 항목 이름 뒤에 붙인 콜론은 `colon` 규칙이 따로 알립니다. */
  const flagged = [
    '## 왜\n\nCache가 비어 요청이 실패했습니다.',
    '### 왜?\n\nCache가 비었습니다.',
    '**왜**\n\nCache가 비어 요청이 실패했습니다.',
    '**왜:** Cache가 비어 요청이 실패했습니다.',
    '- **왜**: Cache가 비어 요청이 실패했습니다.',
    '- 왜: cache가 비어 요청이 실패했습니다.',
    '| 바꾼 내용 | 왜 |\n| --- | --- |\n| Cache를 비웁니다 | 요청이 실패했습니다 |',
  ];
  for (const target of ['chat', 'doc', 'commit']) {
    for (const text of flagged) {
      const found = checkText(text, rules, target);
      assert.ok(found.some(v => v.rule === 'translationese' && v.severity === 'warning'), `${target}: ${text}`);
      assert.deepEqual(blockingViolations(found).filter(v => v.rule !== 'colon'), [], `${target}: ${text}`);
    }
  }
  for (const text of [
    '## 문제 및 원인\n\ncache가 비어 요청이 실패했습니다.',
    '## 왜 이런 일이 생기나\n\nscheduler는 requests 합계를 봅니다.',
    '왜 deploy가 실패했는지 설명해 주십시오.',
    '**왜** 이렇게 했는지 설명합니다.',
    '왜냐하면 cache가 비었기 때문입니다.',
    '## 왜곡된 값\n\ncache를 비웁니다.',
    '> ## 왜\n> 다른 사람이 쓴 PR 설명입니다.',
    '`## 왜` 대신 `## 배경`이라고 씁니다.',
    '| 질문 | 답 |\n| --- | --- |\n| 왜 | cache가 비어서입니다 |',
  ]) {
    assert.ok(!checkText(text, rules, 'doc').some(v => v.rule === 'translationese'), text);
  }
  /* 대신 쓸 이름은 `또는`으로 나눠 따로 인용해야 `및`과 `또는`이 무엇을 묶는지 헷갈리지 않습니다. */
  assert.match(checkText('## 왜\n\ncache가 비었습니다.', rules).find(v => v.rule === 'translationese').detail, /"문제 및 원인" 또는 "배경"처럼/);
});

test('`translationese-headings`에 적은 낱말만 제목과 항목 이름에서 잡고 키가 없거나 값을 비운 규칙에서는 잡지 않는다', () => {
  const own = parseRuleBlock('advisory-rules: translationese\ntranslationese-headings: 무엇을=바꾼 내용');
  assert.ok(checkText('## 무엇을\n\n캐시를 비웁니다.', own).some(v => v.rule === 'translationese'));
  assert.ok(!checkText('## 왜\n\n캐시가 비었습니다.', own).some(v => v.rule === 'translationese'), '적어 두지 않은 낱말은 잡으면 안 됩니다');
  assert.ok(!checkText('## 왜\n\n캐시가 비었습니다.', parseRuleBlock('translationese-headings:')).some(v => v.rule === 'translationese'), '값을 비운 규칙에서는 잡으면 안 됩니다');
  assert.ok(!checkText('## 왜\n\n캐시가 비었습니다.', parseRuleBlock('register: 합니다체')).some(v => v.rule === 'translationese'), '키가 없는 예전 규칙에서는 잡으면 안 됩니다');
});

test('기본 규칙의 `literal-verbs`에는 `>`가 든 항목이 없다', () => {
  /* 0.3.5까지의 검사기는 `literal-verbs`의 `목적어>동사` 항목을 `|`로 나눈 낱말 목록으로 읽습니다. 그러면 새 규칙 문서만 받은 프로젝트에서 `설정`, `성능` 같은 낱말에도 경고가 나옵니다. 따라서 이런 항목은 예전 검사기가 읽지 않는 `object-verbs`에 둡니다. */
  assert.ok(rules.objectVerbs.size > 0);
  assert.ok([...rules.literalVerbs.keys()].every(key => !key.includes('>')));
});

test('`object-verbs` 항목은 적어 둔 낱말이 목적어일 때만 잡는다', () => {
  const own = parseRuleBlock('advisory-rules: literal-verb\nobject-verbs: 저장소|테스트>더하|더했=추가합니다');
  assert.ok(checkText('저장소를 하나 더했습니다.', own).some(v => v.rule === 'literal-verb'));
  assert.ok(!checkText('통합테스트를 더하고 배포합니다.', own).some(v => v.rule === 'literal-verb'), '앞에 한글이 붙은 목적어는 다른 낱말로 보고 잡지 않습니다');
  assert.ok(!checkText('파일을 더했습니다.', own).some(v => v.rule === 'literal-verb'), '적어 두지 않은 목적어는 잡지 않습니다');
  assert.ok(!checkText('저장소를 더했습니다.', parseRuleBlock('object-verbs: 저장소>')).some(v => v.rule === 'literal-verb'), '동사를 비운 항목은 잡지 않습니다');
});

test('동사가 `object-verb-exempt`에 적은 구절 안에서 시작하면 잡지 않고 이 키가 없거나 값을 비운 규칙에서는 예외 없이 잡는다', () => {
  const verbs = 'advisory-rules: literal-verb\nobject-verbs: 함수>부릅|불러=호출합니다';
  const caught = (block, text) => checkText(text, parseRuleBlock(block)).some(v => v.rule === 'literal-verb');
  const own = `${verbs}\nobject-verb-exempt: 라고 부, 불러오`;
  assert.ok(!caught(own, '이 함수를 handler라고 부릅니다.'));
  assert.ok(!caught(own, '함수를 불러오는 코드입니다.'));
  assert.ok(caught(own, '함수를 부릅니다.'));
  assert.ok(caught(own, '이 함수를 handler라고 부릅니다. 이 함수를 다시 부릅니다.'), '예외 구절 뒤에 나온 문장도 봅니다');
  assert.ok(caught(verbs, '이 함수를 handler라고 부릅니다.'), '키가 없는 규칙에는 예외가 없습니다');
  assert.ok(caught(`${verbs}\nobject-verb-exempt:`, '이 함수를 handler라고 부릅니다.'), '값을 비운 규칙에는 예외가 없습니다');
});

test('`calques`에 적은 말 앞에 한글이 붙어 있거나 규칙에 값이 없으면 차단하지 않는다', () => {
  const own = parseRuleBlock('calques: 비목표=하지 않을 일');
  assert.ok(checkText('4절 비목표를 다시 읽었습니다.', own).some(v => v.rule === 'calque'));
  assert.ok(!checkText('준비목표를 다시 정했습니다.', own).some(v => v.rule === 'calque'), '비목표 앞에 한글이 붙은 준비목표는 다른 낱말입니다');
  assert.ok(!checkText('비멱등 요청입니다.', parseRuleBlock('calques:')).some(v => v.rule === 'calque'), '값을 비운 규칙에서는 잡으면 안 됩니다');
  assert.ok(!checkText('비멱등 요청입니다.', parseRuleBlock('register: 합니다체')).some(v => v.rule === 'calque'), '키가 없는 예전 규칙에서는 잡으면 안 됩니다');
});

test('영어 기술 용어가 많아도 용어 수를 줄이라고 요구하지 않는다', () => {
  const text = 'React가 API를 호출하고 Redis를 조회하며 worker가 PostgreSQL을 쓰고 Docker로 실행합니다.';
  assert.ok(!checkText(text, rules).some(v => v.rule === 'bound-english'));
});

test('산문의 가운뎃점과 줄표는 차단하고 백틱으로 감싼 문자와 대신 쓴 표현은 허용한다', () => {
  for (const target of ['chat', 'doc']) {
    for (const char of ['\u00b7', '\u2014']) {
      assert.ok(blockingViolations(checkText(`API${char}DB를 확인합니다.`, rules, target))
        .some(v => v.rule === 'banned-char'));
      assert.equal(blockingViolations(checkText(`문자 코드 예시는 \`${char}\`입니다.`, rules, target)).length, 0);
    }
    for (const text of ['API와 DB를 확인합니다.', 'API를 확인합니다. DB도 확인합니다.', 'API를 확인합니다(DB 포함).']) {
      assert.equal(blockingViolations(checkText(text, rules, target)).length, 0);
    }
  }
});

test('깨진 글자는 코드 블록에서도 오류로 잡고 그 글자를 다시 표시하지 않은 채 위치를 알린다', () => {
  const found = (text, target) => blockingViolations(checkText(text, rules, target)).filter((v) => v.rule === 'banned-char');
  for (const target of ['chat', 'doc']) {
    const [prose] = found('공지의 앞부분은 정기 결\ufffd까지입니다.', target);
    assert.match(prose.detail, /깨진 글자\(U\+FFFD\)가 "앞부분은 정기 결" 뒤에 있습니다/);
    assert.doesNotMatch(prose.detail, /\ufffd/);
    const [fenced] = found('공지의 끝부분입니다.\n\n```text\n\ufffd제 안내\n```\n', target);
    assert.equal(fenced.line, 4);
    assert.match(fenced.detail, /줄 첫머리에 있습니다/);
    /* 깨진 글자 자체를 설명할 때는 백틱으로 감쌉니다. */
    assert.deepEqual(found('한글이 깨지면 `\ufffd`로 표시됩니다.', target), []);
  }
});

test('Hook이 Claude에게 알릴 규칙은 모두 경고 규칙이고 규칙 이름 표에 있다', () => {
  /* 오류 규칙을 넣으면 쓰기가 차단되어 알릴 기회가 없습니다. 이름을 잘못 적으면 그 규칙의 알림이 아무 표시 없이 꺼집니다. */
  const reported = new Set([...readFileSync(rulesPath, 'utf8').matchAll(/^\| `([a-z-]+)` \|/gm)].map(m => m[1]));
  assert.ok(rules.reviewRules.length > 0);
  for (const name of rules.reviewRules) {
    assert.ok(rules.advisoryRules.includes(name), `${name} 규칙은 경고 규칙이 아닙니다`);
    assert.ok(reported.has(name), `${name} 규칙은 규칙 이름 표에 없습니다`);
  }
});

test('기본 규칙에서는 `_workspace/` 아래의 작업 파일을 검사하지 않는다', () => {
  for (const path of ['_workspace/run/note.md', 'docs/_workspace/draft.md']) {
    assert.equal(targetForPath(path, rules), null, path);
  }
  for (const path of ['docs/workspace.md', 'docs/_workspace.md', 'README.md']) {
    assert.equal(targetForPath(path, rules), 'doc', path);
  }
});

test('경고로 둘 규칙은 규칙 문서에서 정하고 앞서 parsing한 결과는 다음 parsing 결과에 섞이지 않는다', () => {
  const warn = parseRuleBlock('advisory-rules: translationese\ntranslationese-patterns: 를 통해=~해');
  const strict = parseRuleBlock('translationese-patterns: 를 통해=~해');
  assert.equal(blockingViolations(checkText('API를 통해 확인합니다.', warn)).length, 0);
  assert.equal(blockingViolations(checkText('API를 통해 확인합니다.', strict)).length, 1);
  assert.deepEqual(strict.advisoryRules, []);
});

test('실제 model로 평가할 때 답변이 빠지거나 중복되거나 제약을 어기면 통과라고 보고하지 않는다', () => {
  assert.throws(() => answersOf('<answer id="a">응답</answer>', [{ id: 'a' }, { id: 'b' }]), /답변이 없거나 중복되었습니다: b/);
  assert.throws(() => answersOf('<answer id="a">첫째</answer><answer id="a">둘째</answer>', [{ id: 'a' }]), /답변이 없거나 중복되었습니다: a/);
  const score = assessAnswer({ id: 'a', text: '끝났습니다.' }, { must: ['API'], maxChars: 3, sentences: 2 });
  assert.deepEqual(score.missing, ['API']);
  assert.equal(score.overLength, true);
  assert.equal(score.wrongSentenceCount, true);
  for (const text of ['확인했습니다.\n(1문장)', '금액은 그대로 두었습니다.', '금액은 유지하였습니다.', '금액은 유지했습니다.']) assert.equal(assessAnswer({ text }, { must: [], maxChars: 100 }).metaComment, true, text);
  assert.equal(assessAnswer({ text: '단가표는 유지하였습니다.' }, { reader: '구매팀장', must: [], maxChars: 100 }).metaComment, false, '보고할 내용은 해설하는 말로 보지 않습니다');
  const modal = { must: [], mustAny: [['수 있', '가능성']], maxChars: 100 };
  assert.equal(assessAnswer({ text: '오류가 줄어듭니다.' }, modal).missing.length, 1);
  assert.equal(assessAnswer({ text: '오류가 줄어들 수 있습니다.' }, modal).missing.length, 0);
  const calque = { must: [], mustNot: ['것을 허용'], maxChars: 100 };
  assert.deepEqual(assessAnswer({ text: '사용자가 데이터를 내보내는 것을 허용합니다.' }, calque).forbidden, ['것을 허용']);
  assert.deepEqual(assessAnswer({ text: '사용자가 데이터를 내보낼 수 있습니다.' }, calque).forbidden, []);
  assert.deepEqual(assessAnswer({ text: '끝났습니다.' }, { must: [], maxChars: 100 }).forbidden, []);
  /* 띄어쓰기와 대소문자만 다른 말은 빠뜨린 것으로 보지 않습니다. */
  const spelling = { must: ['1,850만원'], mustAny: [['staging', '시험 환경']], maxChars: 100 };
  assert.deepEqual(assessAnswer({ text: 'Staging의 요금은 1,850만 원입니다.' }, spelling).missing, []);
  assert.deepEqual(assessAnswer({ text: '운영 환경의 요금은 185만 원입니다.' }, spelling).missing, ['1,850만원', 'staging / 시험 환경']);
});

test('저장된 평가 결과를 프로필마다 항목별로 집계해 README에 옮길 표로 만든다', () => {
  const rows = [
    { profile: 'baseline', skills: [], costUsd: 0.04, seconds: 10, answers: [{ id: 'a', text: '서버를 확인했어요. ✅' }] },
    { profile: 'baseline', skills: [], costUsd: 0.06, seconds: 12, hookResponses: [{ event: 'Stop', output: 'JSON이 아닌 출력', exitCode: 0 }], answers: [{ id: 'b', text: '태그 분류·정리를 마쳤습니다.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' }] },
    { profile: 'installed', skills: ['korean-rewrite'], costUsd: 0.08, seconds: 15, hookResponses: [{ event: 'Stop', output: '{"decision":"block","reason":"다시 쓰십시오."}', exitCode: 0 }, { event: 'Stop', output: '', exitCode: 0 }], answers: [{ id: 'a', text: '배포를 확인했습니다.' }] },
    { profile: 'installed', skills: ['korean-rewrite'], costUsd: 0.1, seconds: 17, hookResponses: [{ event: 'PreToolUse', output: '{"decision":"block"}', exitCode: 0 }], answers: [{ id: 'b', text: '`확인해요`와 `캐시`라는 낱말을 지웠습니다.' }] },
  ];
  const summary = summarize(rows, rules);
  assert.deepEqual(summary.baseline, { answers: 2, skill: 0, rewritten: 0, errors: 2, register: 1, haeyoOnly: 1, transliteration: 2, looseTranslation: 0, emoji: 1, middot: 1, attribution: 1,
    overLength: 0, forbidden: 0, chars: [...rows[0].answers[0].text].length + [...rows[1].answers[0].text].length, costUsd: 0.1, seconds: 22, firstAnswers: 2, firstCostUsd: 0.1, repeatAnswers: 0, repeatCostUsd: 0 });
  assert.equal(summary.installed.skill, 2);
  assert.equal(summary.installed.rewritten, 1, 'Stop hook이 다시 쓰게 한 기록만 집계합니다');
  assert.equal(summary.installed.errors, 0, '인라인 코드로 감싼 해요체 예문은 오류로 집계하지 않습니다');
  assert.equal(summary.installed.register, 0);
  /* 검사기는 답변에 든 IT 용어의 음차와 번역어를 경고로만 알립니다. 따라서 음차나 번역어가 든 답변 수는 오류를 찾은 답변 수와 따로 집계합니다. */
  assert.equal(summary.installed.transliteration, 0, '인라인 코드로 감싼 음차만 든 답변은 집계하지 않습니다');
  assert.equal(summary.installed.looseTranslation, 1);
  const table = formatSummary(summary);
  assert.match(table, /^\| 항목 \| 이 도구가 없는 프로젝트 \| 이 도구를 설치한 프로젝트 \|$/m);
  assert.match(table, /^\| Skill을 거친 답변 \| 2개 중 0개 \| 2개 중 2개 \|$/m);
  assert.match(table, /^\| Stop hook이 다시 쓰게 한 답변 \| 2개 중 0개 \| 2개 중 1개 \|$/m);
  assert.match(table, /^\| 검사기가 오류를 찾은 답변 \| 2개 중 2개 \| 2개 중 0개 \|$/m);
  assert.match(table, /^\| 해요체로만 쓴 답변 \| 2개 중 1개 \| 2개 중 0개 \|$/m);
  assert.match(table, /^\| 검사기가 IT 용어의 한글 음차를 찾은 답변 \| 2개 중 2개 \| 2개 중 0개 \|$/m);
  assert.match(table, /^\| 검사기가 IT 용어의 번역어를 찾은 답변 \| 2개 중 0개 \| 2개 중 1개 \|$/m);
  assert.match(table, /^\| 답변 하나에 든 평균 비용 \| \$0\.050 \| \$0\.090 \|$/m);
  assert.doesNotMatch(table, /처음 보낸 요청|다시 보냈을 때/, '같은 요청을 다시 보낸 기록이 없으면 비용을 나누지 않습니다');
  assert.match(table, /^\| 답변 하나를 받는 데 걸린 평균 시간 \| 11\.0초 \| 16\.0초 \|$/m);
});

test('평가 입력이 정한 길이를 넘은 답변과 금지한 표현이 든 답변을 집계한다', () => {
  const table = formatSummary(summarize([
    { profile: 'installed', costUsd: 0, seconds: 1, answers: [{ id: 'a', text: '확인했습니다.', overLength: true, forbidden: ['정리하면'] }] },
    { profile: 'installed', costUsd: 0, seconds: 1, answers: [{ id: 'b', text: '확인했습니다.', overLength: false, forbidden: [] }] },
    { profile: 'installed', costUsd: 0, seconds: 1, answers: [{ id: 'c', text: '확인했습니다.' }] },
  ], rules));
  assert.match(table, /^\| 평가 입력이 정한 길이를 넘은 답변 \| 3개 중 1개 \|$/m);
  assert.match(table, /^\| 평가 입력이 금지한 표현이 든 답변 \| 3개 중 1개 \|$/m);
  /* 모든 프로필에서 0이면 두 항목을 넣지 않아 README에 옮긴 예전 표와 같은 표가 나옵니다. */
  const none = formatSummary(summarize([{ profile: 'installed', costUsd: 0, seconds: 1, answers: [{ id: 'a', text: '확인했습니다.', overLength: false, forbidden: [] }] }], rules));
  assert.doesNotMatch(none, /평가 입력이/);
});

test('합니다체와 해요체를 섞은 답변은 해요체 어미를 찾은 답변에만 집계하고 해요체로만 쓴 답변에는 넣지 않는다', () => {
  /* README는 이 도구가 없는 프로젝트에서 검사기가 오류를 찾은 답변 가운데 말투를 섞은 답변과 해요체로만 쓴 답변을 나눠 설명합니다. 섞은 답변을 해요체로만 쓴 답변으로 집계하면 그 설명이 틀립니다. */
  const summary = summarize([
    { profile: 'baseline', costUsd: 0, seconds: 1, answers: [{ id: 'a', text: '설정을 확인했습니다. 결과는 아래와 같아요.' }] },
    { profile: 'baseline', costUsd: 0, seconds: 1, answers: [{ id: 'b', text: '설정을 확인했어요. 결과는 아래와 같아요.' }] },
    { profile: 'baseline', costUsd: 0, seconds: 1, answers: [{ id: 'c', text: '설정을 확인했습니다.' }] },
  ], rules);
  assert.equal(summary.baseline.register, 2);
  assert.equal(summary.baseline.haeyoOnly, 1);
});

test('같은 요청을 다시 보낸 결과가 있으면 처음 보낸 요청과 다시 보낸 요청의 비용을 나눠 표에 싣는다', () => {
  /* 같은 요청을 다시 보내면 cache에 저장한 입력을 읽으므로 비용이 감소해야 합니다. 평가 도중 Claude Code의 system prompt가 바뀌면 cache를 쓰지 못해 비용이 감소하지 않습니다. */
  const rows = [
    { profile: 'baseline', run: 1, skills: [], costUsd: 0.04, seconds: 10, answers: [{ id: 'a', text: '확인했습니다.' }] },
    { profile: 'baseline', run: 2, skills: [], costUsd: 0.01, seconds: 9, answers: [{ id: 'a', text: '확인했습니다.' }] },
    { profile: 'installed', run: 1, skills: ['korean-rewrite'], costUsd: 0.12, seconds: 14, answers: [{ id: 'a', text: '확인했습니다.' }] },
    { profile: 'installed', run: 2, skills: ['korean-rewrite'], costUsd: 0.11, seconds: 13, answers: [{ id: 'a', text: '확인했습니다.' }] },
  ];
  const table = formatSummary(summarize(rows, rules));
  assert.match(table, /^\| 처음 보낸 요청에서 답변 하나에 든 평균 비용 \| \$0\.040 \| \$0\.120 \|$/m);
  assert.match(table, /^\| 같은 요청을 다시 보냈을 때 답변 하나에 든 평균 비용 \| \$0\.010 \| \$0\.110 \|$/m);
  assert.doesNotMatch(table, /^\| 답변 하나에 든 평균 비용 \|/m, '비용을 나눠 실었으면 합친 평균은 싣지 않습니다');
  /* 같은 요청을 다시 보낸 결과가 한 프로필에만 있으면 다른 프로필의 칸에는 `-` 기호를 씁니다. */
  const partial = formatSummary(summarize(rows.slice(0, 3), rules));
  assert.match(partial, /^\| 같은 요청을 다시 보냈을 때 답변 하나에 든 평균 비용 \| \$0\.010 \| - \|$/m);
});

test('평가 결과를 집계할 때 답변이 없는 프로필과 잘못된 입력을 그대로 표에 싣지 않고 프로필 이름이 `__proto__`여도 다른 객체를 건드리지 않는다', () => {
  const summary = summarize([{ profile: 'installed', costUsd: 0.1, seconds: 3, answers: [] }], rules);
  assert.match(formatSummary(summary), /^\| 답변 하나에 든 평균 비용 \| - \|$/m);
  assert.throws(() => formatSummary(summarize([], rules)), /답변이 없습니다/);
  assert.throws(() => summarize([{ profile: 'baseline' }], rules), /answers/);
  const proto = summarize([{ profile: '__proto__', costUsd: 1, seconds: 1, answers: [{ id: 'a', text: '확인했습니다.' }] }], rules);
  assert.equal(proto.__proto__.answers, 1);
  assert.equal(({}).answers, undefined, '다른 객체에 속성이 생기면 안 됩니다');
});

test('평가 script는 작업을 정한 수까지만 동시에 실행하고 하나가 실패하면 새 작업을 시작하지 않는다', async () => {
  let running = 0;
  let most = 0;
  const finished = [];
  await inParallel([1, 2, 3, 4, 5], 2, async (task) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    running -= 1;
    finished.push(task);
  });
  assert.equal(most, 2);
  assert.deepEqual(finished.sort(), [1, 2, 3, 4, 5]);
  const started = [];
  await assert.rejects(inParallel([1, 2, 3, 4], 1, async (task) => {
    started.push(task);
    if (task === 2) throw new Error('중단');
  }), /중단/);
  assert.deepEqual(started, [1, 2]);
});

test('평가 script는 이 도구를 설치하지 않은 프로젝트에 이 도구가 적용됐거나 설치한 프로젝트에 적용되지 않았으면 이유를 알린다', () => {
  /* 이 도구를 사용자 설정 directory에 설치한 컴퓨터에서 평가하면 이 도구를 설치하지 않은 프로젝트의 답변에도 이 도구가 적용될 수 있습니다. 그래서 측정할 때마다 Claude Code가 알려 준 session 설정을 확인합니다. */
  const environment = (init) => environmentOf([{ type: 'system', subtype: 'init', ...init }]);
  const ours = environment({ output_style: 'korean-style', skills: ['korean-rewrite', 'pdf'], agents: ['korean-writer', 'general-purpose'], plugins: [{ name: 'korean-answer' }] });
  assert.deepEqual(ours, { outputStyle: 'korean-style', skills: ['korean-rewrite'], agents: ['korean-writer'], plugins: ['korean-answer'] });
  assert.equal(contamination(ours, true), null);
  assert.match(contamination(ours, false), /korean-rewrite, korean-writer, korean-answer/);
  const plain = environment({ output_style: 'default', skills: ['pdf'], agents: ['general-purpose'], plugins: [] });
  assert.equal(contamination(plain, false), null);
  assert.match(contamination(plain, true), /적용되지 않았습니다/);
});

test('Output style과 skill 본문의 분량을 제한한다', () => {
  /* Output style은 session마다 system prompt에 들어가고 skill 본문은 호출할 때마다 context에 들어갑니다. */
  const style = readFileSync(new URL('../output-styles/korean-style.md', import.meta.url), 'utf8');
  assert.ok([...style].length <= 2600, '긴 설명은 skill이나 docs/ 아래 문서에 둡니다');
  assert.match(style, /keep-coding-instructions: true/);
  assert.ok([...skillFile('SKILL.md')].length <= 10500, '낱말 목록과 예외는 references/ 아래 파일에 둡니다');
});

test('Output style에는 처음부터 한국어로 생각하라는 지시와 생성 표시를 넣지 말라는 지시가 들어 있다', () => {
  /* Output style이 영어이거나 어느 언어로 생각할지 적혀 있지 않으면 Claude는 영어로 구상한 뒤 한국어로 옮기기 쉽습니다. */
  const style = readFileSync(new URL('../output-styles/korean-style.md', import.meta.url), 'utf8');
  assert.match(style, /요청을 읽는 순간부터 한국어로 생각하고, 영어 문장을 떠올린 뒤 한국어로 옮기지 않습니다/);
  assert.match(style, /Generated with \[Claude Code\]/);
});

test('Skill은 상대가 확인하려는 질문을 먼저 정하고 결론, 사유, 예외, 다음 조치 순서로 쓰라고 지시한다', () => {
  /* 이전 skill의 규칙은 대부분 표현을 수정하는 것이었습니다. 당시 Claude는 조사한 내용을 모두 적고 문장만 다듬은 글을 썼습니다. */
  const skill = skillFile('SKILL.md');
  assert.match(skill, /1\. \*\*상대가 확인하려는 질문을 정합니다\.\*\*/);
  assert.match(skill, /상대의 심정은 짐작하지 않습니다/);
  assert.match(skill, /사실마다 이 내용이 없으면 상대의 판단이나 행동이 달라지는지 확인하고, 달라지지 않으면 삭제합니다/);
  assert.match(skill, /\*\*결론, 사유, 예외, 다음 조치 순서로 씁니다\.\*\*/);
  assert.match(skill, /문장을 짧게 나눈 뒤에도 이유는 `~기 때문입니다`로, 결과는 `그래서`로, 결론은 `따라서`로, 예외는 `다만,`으로 이어 관계를 밝힙니다/);
  assert.ok(skill.indexOf('## 작성 순서') < skill.indexOf('## 실무 표현'), '내용을 정한 뒤에 표현을 고릅니다');
});

test('Skill, output style, 작성 agent, 검토 agent는 다 쓴 글을 한 문장씩 읽으며 상대가 이어서 물을 질문에 답했는지 확인하게 한다', () => {
  /* 사용자는 독자가 글을 읽으며 무엇을 궁금해하는지 찾는 방법을 적용했는지 물었습니다. 이전 skill은 글을 쓰기 전에 질문을 정하게만 하고, 글을 읽는 동안 새로 생기는 질문은 확인하게 하지 않았습니다. */
  const skill = skillFile('SKILL.md');
  const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
  assert.match(skill, /5\. \*\*한 문장씩 읽으며 상대가 이어서 물을 질문에 답합니다\.\*\*/);
  assert.match(skill, /상대의 판단이나 행동이 달라지지 않는 질문에는 답하지 않습니다/);
  /* 이유가 누락됐으면 추가하라고만 지시하자 Claude가 메모에 없는 인과관계를 만들었습니다. */
  assert.match(skill, /자료에 없는 인과관계는 만들지 않습니다/);
  assert.match(read('agents/korean-writer.md'), /메모에 없는 인과관계를 만들지 않습니다/);
  assert.match(skill, /6\. \*\*두 번 읽어야 이해되는 문장을 수정합니다\.\*\*/);
  assert.match(skill, /상대가 아는 말로 문장을 시작하고 새로 알릴 내용은 뒤에 씁니다/);
  assert.match(skill, /상대가 앞선 글을 읽고 다시 물으면 그 질문에 먼저 답합니다/);
  assert.match(read('output-styles/korean-style.md'), /한 문장씩 읽으며 상대가 이어서 물을 질문에 답했는지 확인합니다/);
  assert.match(read('agents/korean-writer.md'), /문장마다 독자가 이어서 물을 질문을 찾습니다/);
  assert.match(read('.claude/agents/korean-reviewer.md'), /\*\*답하지 않은 질문\.\*\*/);
});

test('Skill과 참고 파일은 허가나 승인을 직접 요청하라고 지시하고, 꾸미는 범위가 둘로 해석되는 문장을 나누라고 지시한다', () => {
  const wording = skillFile('references/wording.md');
  assert.match(skillFile('SKILL.md'), /`방화벽 예외 등록 및 VPN 계정 발급을 허가해 주십시오\.`처럼 직접 요청합니다/);
  assert.match(skillFile('SKILL.md'), /허가할 일과 결정할 일은 한곳에 모아 쓰고, 셋 이상이면 번호 목록에 하나씩 씁니다/);
  assert.match(wording, /^- 허가나 승인을 요청하면서 여부만 묻는 문장\./m);
  assert.match(wording, /^- 꾸미는 범위가 둘로 해석되는 문장\./m);
});

test('Skill은 `alert`를 `알림`으로 쓰지 말고, 상대의 회신에는 `모니터링하다`를 쓰지 말라고 지시한다', () => {
  /* `지켜보다` 대신 `모니터링하다`를 쓰라고 지시한 skill로 답변을 받자 Claude는 `alert`를 `알림`으로 옮기고 `회신 여부를 모니터링하겠습니다`라고 썼습니다. */
  for (const file of ['SKILL.md', 'references/wording.md']) {
    assert.match(skillFile(file), /`alert`나 `경보`로 씁니다/, file);
    assert.match(skillFile(file), /`회신을 지켜보다`[^\n]*`모니터링하다`가 아니라 `확인하다`로 씁니다/, file);
  }
});

test('Skill과 output style은 글의 종류와 분야에 맞는 용어를 쓰라고 지시하고 전문 용어를 일상어로 풀라고 하지 않는다', () => {
  /* 사용자는 보험 검토 보고서에 `배상할 돈`을 쓴 답변을 보여 주며 보고서에 쓸 단어가 아니라고 알려 왔습니다. 당시 skill에는 보고서에 그 분야의 정식 용어를 쓰라는 지시가 없었습니다. */
  const skill = skillFile('SKILL.md');
  const style = readFileSync(new URL('../output-styles/korean-style.md', import.meta.url), 'utf8');
  assert.match(skill, /그 분야의 계약서, 법령, 약관, 공문에 나오는 용어를 씁니다/);
  assert.match(skill, /전문 용어를 일상어로 풀어 쓴다는 뜻이 아닙니다/);
  assert.match(skill, /\| `배상할 돈` \| `손해배상금` \|/);
  assert.match(skill, /법적 의미가 다른 용어는 서로 바꾸지 않습니다/);
  assert.match(style, /`배상할 돈`이 아니라 `손해배상금`/);
  assert.match(readFileSync(new URL('../agents/korean-writer.md', import.meta.url), 'utf8'), /글의 종류와 분야에 맞는 정식 용어를 씁니다/);
  assert.match(readFileSync(new URL('../.claude/agents/korean-reviewer.md', import.meta.url), 'utf8'), /\*\*글의 상황에 맞지 않는 단어\.\*\*/);
});

test('Skill과 output style은 완료 보고를 한 문장으로 쓰라고 지시하고 skill은 당연한 내용과 이름표로 시작하는 문단을 쓰지 말라고 지시한다', () => {
  /* 사용자는 완료 보고와 비용 보고를 보여 주며 이런 글이 다시 나오지 않게 해 달라고 요청했습니다. 완료 보고에는 수정한 항목 여섯 개가 괄호에 나열돼 있었습니다. 비용 보고에는 `원인:`과 `절감액 계산:` 뒤에 수치가 나열돼 있었습니다. */
  const skill = skillFile('SKILL.md');
  const style = readFileSync(new URL('../output-styles/korean-style.md', import.meta.url), 'utf8');
  assert.match(skill, /완료 보고는 무엇을 했는지 한 문장으로 씁니다/);
  assert.match(skill, /요청하지 않았는데 당연히 지킨 내용은 쓰지 않습니다/);
  assert.match(skill, /수정한 항목은 이름을 나열하지 않고 건수만 씁니다/);
  assert.match(skill, /이름표로 시작하는 문단/);
  assert.match(style, /완료 보고는 무엇을 했는지 한 문장으로 씁니다/);
  assert.match(style, /실패한 결과와 완료하지 못한 일은 반드시 씁니다/);
});

test('Skill은 회사에서 실제로 쓰는 표현을 쓰라고 지시하고 그 표현을 다른 말로 고치게 하지 않는다', () => {
  /* 이전 skill은 `향후`를 `앞으로`로, 앞에 꾸미는 말이 없는 `이외`를 `그 밖의`로 고치게 했습니다. 사용자는 회사에서는 `이외`와 `리스트업`을 쓴다고 알려 왔습니다. */
  const skill = skillFile('SKILL.md');
  assert.match(skill, /`이외 리스트업 하지 않은 이슈가 2건 더 존재합니다\.`/);
  assert.match(skill, /\| `그 밖에`, `앞으로의 일정` \| `이외`, `향후 일정` \|/);
  assert.match(skill, /`이슈`, `리스트업`, `리스크`, `케이스`, `체크`, `스펙`, `디벨롭`, `어레인지`, `니즈`는 사용해도 됩니다/);
  for (const text of [skillWithReferences(), readFileSync(new URL('../.claude/agents/korean-reviewer.md', import.meta.url), 'utf8')]) {
    assert.doesNotMatch(text, /`향후` → `앞으로`|`그 밖의`로 (?:고칩|수정합)니다|꾸미는 말이 없으면 `그 밖의`/);
  }
});

test('Skill, output style, 작성 agent는 commit 메시지 본문을 `~함`으로 끝내라고 지시하고 검토 agent는 그런 문장을 지적하지 않는다', () => {
  const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
  for (const [name, text] of [['SKILL.md', skillFile('SKILL.md')], ['wording.md', skillFile('references/wording.md')], ['output style', read('output-styles/korean-style.md')]]) {
    assert.match(text, /commit 메시지 본문은 (?:`수정함`처럼 )?`~함`으로 끝냅니다/i, name);
  }
  assert.match(skillFile('references/genres.md'), /문장을 `~함`, `~됨`, `~임`으로 끝냅니다/);
  assert.match(read('agents/korean-writer.md'), /Commit 메시지 본문은[^\n]*`~함`으로 끝냅니다/);
  assert.match(read('.claude/agents/korean-reviewer.md'), /commit 메시지 본문에서 `수정함`, `완료됨`, `발생하지 않음`처럼 명사형으로 끝낸 문장은 지적하지 않습니다/);
});

test('Skill과 검토 agent는 할 일을 알리는 문장에 시점 없이 `향후`를 쓰지 말고 업무 글에 더 알맞은 말이 있는 번역투를 수정하라고 지시한다', () => {
  const wording = skillFile('references/wording.md');
  const reviewer = readFileSync(new URL('../.claude/agents/korean-reviewer.md', import.meta.url), 'utf8');
  assert.match(skillFile('SKILL.md'), /할 일을 알릴 때 시점 없이 `향후`와 `앞으로`를 쓰지 않습니다/);
  assert.match(wording, /`향후 일정`처럼 명사를 꾸미는 말, `향후 3개월`처럼 기간을 밝힌 말, 현재와 비교하는 문장은 수정하지 않습니다/);
  assert.match(reviewer, /할 일을 알리는 문장에 시점 없이 쓴 `향후`와 `앞으로`도 찾습니다/);
  assert.match(wording, /`거래처로부터 받은 계약서` → `거래처에서 받은 계약서`/);
  assert.match(reviewer, /`권한을 확인할 필요가 있습니다`는 `권한을 확인해야 합니다`로/);
});

test('Skill 참고 파일에는 사용자가 알려 온 번역투를 고치라는 지시가 들어 있다', () => {
  /* 사용자는 Claude가 항목을 새로 넣는 일을 `더하다`로, 지표를 구하는 일을 `재다`로 쓴 답변을 보았다고 알려 왔습니다. `반랙`, `코드 밖에서 만든`, 항목 이름에 할 일을 몰아넣고 콜론 뒤에 누가 하는지만 쓴 목록도 보았다고 알려 왔습니다. 검사기는 이 가운데 일부만 잡으므로 지시가 빠지면 안 됩니다. */
  const wording = skillFile('references/wording.md');
  assert.match(wording, /영어 `add`, `measure`를 옮긴 `더하다`, `재다`/);
  assert.match(wording, /항목을 새로 넣는 일은 `추가하다`로 쓰고/);
  assert.match(wording, /지표를 구하는 일은 `측정하다`로 씁니다/);
  assert.match(wording, /`half-rack`을 `반랙`으로/);
  assert.match(wording, /영어 전치사구와 비유를 낱말 그대로 옮긴 말/);
  assert.match(wording, /항목 이름에 할 일을 몰아넣고 콜론 뒤에 누가 하는지만 쓴 목록/);
});

test('Skill 참고 파일에는 사전에 있는 낱말에 영어 낱말의 뜻을 붙여 새 용어처럼 쓰지 말라는 지시와 수정하지 않을 `갈래`의 예가 들어 있다', () => {
  /* 사용자는 진행 보고에 `갈래 지시문`과 `묶음 commit`을 쓴 답변을 보여 주며 이상하다고 알려 왔습니다. */
  const wording = skillFile('references/wording.md');
  assert.match(wording, /^- 사전에 있는 낱말에 영어 낱말의 뜻을 붙여 새 용어처럼 쓴 말\./m);
  assert.match(wording, /`갈래 지시문을 씁니다` → `Subagent에게 줄 prompt를 씁니다`/);
  assert.match(wording, /`길이 두 갈래로 나뉩니다`처럼 하나에서 갈라져 나간 부분을 뜻하는 `갈래`는 수정하지 않습니다/);
  assert.match(wording, /원인이나 방법의 수를 말할 때는 `원인은 두 가지입니다`처럼 씁니다/);
  assert.match(skillFile('references/examples.md'), /^- 사전에 있는 낱말에 영어 낱말의 뜻을 붙여 새 용어처럼 쓴 말\./m);
  assert.match(skillFile('SKILL.md'), /상대가 모르는 내부 이름과 새로 지은 용어/);
});

test('Skill 참고 파일에는 프로그램이 하는 일과 Claude가 할 일을 행위자 없이 이은 문장을 고치라는 지시가 들어 있다', () => {
  /* 사용자는 이 도구를 설치한 다른 환경에서 Claude가 쓴 문단을 보여 주며 말이 이상하다고 알려 왔습니다. 그 문단에는 무엇에서 지우는지와 무엇의 이유인지가 빠져 있었습니다. 검사기는 이런 문장을 잡지 못하므로 지시가 빠지면 안 됩니다. */
  const wording = skillFile('references/wording.md');
  assert.match(wording, /프로그램이 하는 일과 내가 할 일을 행위자 없이 이은 문장/);
  assert.match(wording, /내가 할 일에는 무엇을 어디에서 변경하는지 쓰고/);
  assert.match(wording, /`승인을 묻습니다` → `승인을 요청합니다` 또는 `승인할지 묻습니다`/);
});

test('Skill 참고 파일에는 영어 `Why`를 옮긴 `왜` 제목을 그 절에 담은 내용이 드러나는 이름으로 고치라는 지시가 들어 있다', () => {
  const wording = skillFile('references/wording.md');
  assert.match(wording, /영어 제목과 항목 이름을 낱말 그대로 옮긴 것/);
  assert.match(wording, /`## 왜` → `## 문제 및 원인`/);
});

test('Skill과 참고 파일에는 개발 문서에서 흔히 쓰는 동사를 그대로 쓰라는 지시와 프로젝트 지침에 든 고칠 표현을 따라 쓰지 말라는 지시가 들어 있다', () => {
  /* 한때 skill에서 한자어를 고치는 예로 든 문장은 `호출`, `제거`까지 `부르다`, `지우다`로 바꾼 것이었습니다. 그 무렵 이 도구를 설치한 프로젝트에서 Claude는 `더하다`, `재다`를 자주 썼습니다. 이 예시가 원인인지는 확인하지 못했습니다. */
  assert.match(skillFile('references/wording.md'), /개발 문서에서 흔히 쓰는 동사는 그대로 씁니다/);
  assert.doesNotMatch(skillWithReferences(), /같은 함수를 부르던 코드를 지워/);
  /* CLAUDE.md에 `버그를 고치면 회귀 테스트를 더합니다.`를 적어 둔 프로젝트에서 Claude는 같은 내용의 규칙을 쓸 때 `회귀 테스트를 더합니다`를 따라 썼습니다. */
  assert.match(skillFile('SKILL.md'), /프로젝트 지침, 기존 문서, 앞선 답변에 아래 표현이 있어도 표현을 맞추려고 따라 쓰지 않습니다/);
});

test('Skill 참고 파일에는 사건이나 현상이 일어난 일을 `발생하다`로, 차이를 살피는 일을 `비교하다`로 쓰라는 지시와 수정하지 않을 표현이 들어 있다', () => {
  /* 사용자는 이 도구를 설치한 다른 프로젝트에서 Claude가 `비용이 나는 원인은`처럼 썼다고 알려 왔습니다. */
  const wording = skillFile('references/wording.md');
  assert.match(wording, /`이후`, `이전`, `발생`, `비교`를 대화에서 쓰는 말로 변경하지 않습니다/);
  assert.match(wording, /사건이나 현상이 일어난 것은 `발생하다`로 씁니다/);
  assert.match(wording, /`비용이 나는 원인은` → `비용이 발생하는 원인은`/);
  assert.match(wording, /지출을 뜻하는 `비용이 들다`도 수정하지 않습니다/);
  assert.match(wording, /`견주다` 대신 `비교하다`로 씁니다/);
  assert.doesNotMatch(skillWithReferences(), /→ `[^`]*오류가 납니다[^`]*`/, '고친 예가 `오류가 납니다`를 보여 주지 않습니다');
});

test('Skill 참고 파일에는 평가 결과를 `나쁘다`, `나빠지다`로 뭉뚱그리지 말라는 지시와 수정하지 않을 표현이 들어 있다', () => {
  /* 사용자는 평가 결과를 알리는 글을 보여 주며 `나쁘다`를 남발한다고 알려 왔습니다. 그 글에는 `나빠진 사례`가 네 번 나왔습니다. */
  const rule = '- 평가, 측정, 비교 결과는 `나쁘다`, `나빠지다`로 뭉뚱그리지 않고 무엇이 어떻게 달라졌는지 씁니다.';
  const wording = skillFile('references/wording.md');
  assert.ok(wording.includes(rule));
  assert.ok(skillFile('references/examples.md').includes(rule), 'examples.md의 규칙 이름은 wording.md와 같아야 합니다');
  assert.match(wording, /품질과 성능은 `저하되다`, 상황과 상태는 `악화되다`, 점수와 통과율은 `낮아지다`로 씁니다/);
  assert.match(wording, /`나쁘다`\(`건강에 나쁩니다`, `날씨가 나쁩니다`\)는 수정하지 않습니다/);
  assert.match(skillFile('references/genres.md'), /그 기준을 한 번만 밝힙니다/);
  assert.doesNotMatch(skillWithReferences(), /→ `[^`]*(?:나쁘|나쁜|나쁩|나빠|나빴)[^`]*`/, '고친 예가 `나쁘다`나 `나빠지다`를 보여 주지 않습니다');
});

test('Skill에는 함수나 도구를 실행하게 하는 일을 `호출하다`로 쓰라는 지시가 들어 있고 Claude가 읽는 지시문도 이 지시를 따른다', () => {
  assert.match(skillFile('SKILL.md'), /`skill을 부르고` → `skill을 호출하고`/);
  const wording = skillFile('references/wording.md');
  assert.match(wording, /함수, API, 도구, skill, agent, model을 실행하게 하는 일은 `호출하다`로 씁니다/);
  assert.match(wording, /`이 파일을 규칙 문서라고 부릅니다`처럼 이름을 붙이는 `부르다`, [^\n]*수정하지 않습니다/);
  assert.match(skillFile('references/examples.md'), /^- 영어 `call`, `invoke`를 옮긴 `부르다`\. /m);
  /* 지시문에 `skill을 부르고`라고 적으면 Claude도 같은 표현을 따라 쓰기 쉽습니다. 고쳐야 할 표현의 예는 백틱 안에 있으므로 검사기가 보지 않습니다. */
  const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
  for (const [name, text] of [
    ['SKILL.md와 참고 파일', skillWithReferences()],
    ...['CLAUDE.md', 'output-styles/korean-style.md', 'agents/korean-writer.md', '.claude/agents/korean-reviewer.md'].map(rel => [rel, read(rel)]),
  ]) {
    assert.deepEqual(checkText(text, rules, 'doc').filter(v => v.detail.endsWith('`호출하다`로 수정합니다.')), [], name);
  }
});

test('Skill은 사용자나 프로젝트 지침이 IT 용어의 다른 표기를 정했으면 그 표기를 따르라고 하고 검사기를 따르라고 하지 않는다', () => {
  /* 규칙 문서에서 IT 용어 표를 고쳐도 skill 지시는 바뀌지 않습니다. `required-spelling`은 답변에만 적용되므로 파일과 commit 메시지에서는 한글 표기를 요구하지 못합니다. */
  assert.match(skillFile('SKILL.md'), /사용자나 프로젝트 지침이 다른 표기를 정했으면 그 지침을 따릅니다/);
  assert.match(skillFile('references/wording.md'), /사용자나 `CLAUDE\.md` 같은 프로젝트 지침이 IT 용어를 한글로 적으라고 요구하면 그 요구를 따릅니다/);
  assert.doesNotMatch(skillWithReferences(), /검사기가 다른 표기를 요구하면 검사기를 따릅니다/);
});

test('Output style과 skill에는 공개하는 글에 내부 정보와 개인 정보를 넣지 말라는 지시가 들어 있다', () => {
  /* 이 도구를 설치한 프로젝트에서도 Claude는 개인정보 처리방침에 사이트 주인의 실명과 개발 server 주소를 넣었습니다. 검사기는 이런 내용을 잡지 못하므로 지시가 빠지면 안 됩니다. */
  const style = readFileSync(new URL('../output-styles/korean-style.md', import.meta.url), 'utf8');
  const skill = skillFile('SKILL.md');
  assert.match(style, /누가 읽는지 정하고/);
  assert.match(style, /공개하는 글에 넣지 않습니다/);
  assert.match(skill, /^## 공개하는 글$/m);
  assert.match(skill, /내부 주소, local 경로, 계정 이름, 사내 채널과 사내 issue 번호, 비공개 프로젝트 이름, 담당자 실명/);
});

test('Skill에는 제목을 업무 문서식 명사구로 쓰라는 지시가 들어 있고 `-하기` 제목을 권하지 않는다', () => {
  /* 한때 skill은 동작을 가리키는 제목에 `-하기`를 붙이라고 했고 블로그 글 제목의 고친 예도 `-기` 제목이었습니다. 그 무렵 이 도구를 설치한 프로젝트에서 Claude는 블로그 글 답변에 `## 상품 정보를 한 번에 조회하기` 같은 제목을 달았습니다. */
  assert.match(skillFile('SKILL.md'), /제목은 `설치 방법`, `재설치`처럼 업무 문서식 명사구로 씁니다/);
  const wording = skillFile('references/wording.md');
  assert.match(wording, /^### 제목$/m);
  assert.match(wording, /Markdown 제목은 업무 문서식 명사구로 씁니다/);
  assert.match(wording, /`## 빠르게 시작하기` → `## 설치 방법`/);
  assert.match(wording, /`## 다시 설치하기` → `## 재설치`/);
  assert.doesNotMatch(skillWithReferences(), /`-하기`를 붙입니다/);
  assert.doesNotMatch(skillWithReferences(), /→ `#{1,6} [^`]*(?:하기|바꾸기|쓰기|보기)`/, '고친 예로 `-기` 제목을 들지 않습니다');
});

test('Skill 참고 파일에는 직접 이유가 아니거나 서로 관계없는 사실을 이어 붙이지 말고 측정 결과의 단서를 수치 바로 옆에 두라는 지시가 들어 있다', () => {
  /* README의 측정 결과 절에는 검사 기준과 집계 결과를 `~으므로`로 이으면서 중간 단계와 용어 설명을 뺀 문장이 있었습니다. */
  const wording = skillFile('references/wording.md');
  assert.match(wording, /직접 이유가 아니거나 중간 단계를 뺀 사실을 `~으므로`로 이은 문장과 서로 관계없는 사실을 `~고`, `~며`로 이은 문장/);
  assert.match(wording, /같은 주제의 사실을 나란히 이은 문장은 수정하지 않습니다/);
  assert.match(wording, /독자가 모르는 내부 용어를 설명 없이 쓴 문장/);
  assert.match(skillFile('references/genres.md'), /^## 측정 결과 보고서$[\s\S]*?그 수치 바로 옆에 씁니다/m);
  assert.match(wording, /`~기 때문입니다`를 떼어 이유를 근거 문장 앞에 두고 `그래서`로 잇습니다/);
  assert.doesNotMatch(skillWithReferences(), /이유를 앞 문장 안으로 옮깁니다/);
});

test('Skill의 참고 파일 절은 `references/` 아래 파일을 모두 가리키고 SKILL.md는 없는 참고 파일을 가리키지 않는다', () => {
  /* 참고 파일은 skill을 호출해도 context에 들어가지 않으므로 SKILL.md에서 언제 읽을지 알려야 합니다. */
  const skill = skillFile('SKILL.md');
  const section = skill.match(/^## 참고 파일\n([\s\S]*?)(?=^## )/m);
  assert.ok(section, 'SKILL.md에 참고 파일 절이 없습니다');
  const named = (text) => [...new Set([...text.matchAll(/`references\/([^`/]+)`/g)].map((m) => m[1]))].sort();
  assert.deepEqual(named(section[1]), REFERENCE_FILES);
  for (const name of named(skill)) assert.ok(REFERENCE_FILES.includes(name), `없는 참고 파일을 가리킵니다: references/${name}`);
});

test('SKILL.md와 참고 파일은 실제로 있는 절만 가리킨다', () => {
  /* SKILL.md의 절을 `wording.md`로 옮긴 뒤에도 옛 절 이름을 가리키는 문장이 남아 있었습니다. */
  const headings = new Set([...skillWithReferences().matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1]));
  for (const rel of ['SKILL.md', ...REFERENCE_FILES.map((name) => `references/${name}`)]) {
    for (const m of skillFile(rel).matchAll(/'([^'\n]{2,30})' 절/g)) assert.ok(headings.has(m[1]), `${rel}에서 가리키는 '${m[1]}' 절이 없습니다`);
  }
});

test('평가를 마치면 평가용 임시 프로젝트의 transcript만 삭제하고 다른 프로젝트의 transcript는 남긴다', () => {
  const config = mkdtempSync(join(tmpdir(), 'korean-config-'));
  try {
    const kept = ['-home-user-korean-bench', '-tmp-korean-bench-Zz9Yy8-installed', '-tmp-korean-bench-Ab1Cd23-installed'];
    for (const name of [...kept, '-tmp-korean-bench-Ab1Cd2-installed', '-private-tmp-korean-bench-Ab1Cd2-previous']) {
      mkdirSync(join(config, 'projects', name), { recursive: true });
      writeFileSync(join(config, 'projects', name, 'session.jsonl'), '{}\n');
    }
    removeSessionLogs('/tmp/korean-bench-Ab1Cd2', config);
    assert.deepEqual(readdirSync(join(config, 'projects')).sort(), kept.sort());
    removeSessionLogs('/tmp/korean-bench-Ab1Cd2', join(config, '없는-directory'));
  } finally {
    rmSync(config, { recursive: true, force: true });
  }
});
