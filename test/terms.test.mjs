/* IT 용어 표기, 번역투 목록, `세다`, `미루다`, `갈래`, 한자어, 구어 낱말, 격식 있는 문어체에서 다른 말로 수정할 낱말, 보고서에 맞지 않는 일상어 규칙의 회귀 test입니다. 잡아야 할 문장과 잡으면 안 되는 문장을 함께 둡니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadRules, parseRuleBlock } from '../scripts/lib/rules.mjs';
import { blockingViolations, checkText, checkToolCall } from '../scripts/lib/check.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES = loadRules(join(ROOT, 'docs', 'rules.md'));
const TERM_RULES = ['transliteration', 'ambiguous-transliteration', 'loose-translation'];

/* 지정한 규칙에 걸린 위반만 돌려줍니다. */
const caught = (text, rules, target = 'doc', options = {}) => checkText(text, RULES, target, options).filter((v) => rules.includes(v.rule));

/* ---------------------------------------------------------------------------  IT 용어 표기  --------------------------------------------------------------------------- */

test('개발자가 읽는 문서와 commit 메시지에 쓴 IT 용어의 한글 음차는 오류로 차단하고 영어 원어를 알린다', () => {
  const cases = [
    ['커밋하기 전에 확인합니다.', 'commit'], ['머지한 뒤 확인합니다.', 'merge'], ['리포지토리를 만들었습니다.', 'repository'],
    ['브랜치를 나눴습니다.', 'branch'], ['빌드가 끝났습니다.', 'build'], ['캐시를 비웠습니다.', 'cache'],
    ['파이프라인을 고쳤습니다.', 'pipeline'], ['스크립트를 실행합니다.', 'script'], ['디렉터리를 만듭니다.', 'directory'],
    ['회귀 테스트를 추가합니다.', 'test'], ['서버를 띄웁니다.', 'server'], ['서버리스로 전환합니다.', 'serverless'],
    ['온디맨드 요금이 줄었습니다.', 'on-demand'], ['커넥션 풀을 늘렸습니다.', 'connection pool'], ['로드밸런서를 추가했습니다.', 'load balancer'],
    ['브라우저에서 엽니다.', 'browser'], ['폴더를 지웠습니다.', 'folder'], ['모델을 바꿨습니다.', 'model'],
    ['프롬프트를 고쳤습니다.', 'prompt'], ['세션이 끊겼습니다.', 'session'], ['토큰이 만료됐습니다.', 'token'],
    ['로그를 읽었습니다.', 'log'], ['옵션을 켰습니다.', 'option'],
  ];
  for (const [text, english] of cases) {
    for (const target of ['doc', 'commit']) {
      const found = checkText(text, RULES, target).filter((v) => v.rule === 'transliteration');
      assert.equal(found.length, 1, `${target}: ${text}`);
      assert.equal(found[0].severity, 'error', `${target}: ${text}`);
      assert.ok(found[0].detail.includes(`"${english}"`), `${text}: ${found[0].detail}`);
    }
  }
});

test('음차 뒤에 조사, `-하다`, `-되다`, 접미사가 붙어도 잡고 영어 낱말 바로 뒤에 붙은 음차도 잡는다', () => {
  for (const text of ['main에 커밋했습니다.', '머지되면 알립니다.', '테스트용 data를 올렸습니다.', 'server별로 서버별 설정을 나눕니다.', '토큰화된 문장입니다.', 'API서버를 다시 띄웠습니다.', '로그상으로는 정상입니다.']) {
    assert.ok(caught(text, ['transliteration']).length > 0, text);
  }
});

test('다른 낱말에 든 음차, 뒤에 다른 말이 이어진 음차, 숫자 바로 뒤의 낱말, `데이터`와 `이슈`처럼 그대로 쓰는 외래어는 잡지 않는다', () => {
  for (const text of [
    '나머지 파일은 지웠습니다.',
    '머지않아 새 버전이 나옵니다.',
    '캐시백 혜택을 받았습니다.',
    '주간 리포트를 보냈습니다.',
    '레포트를 제출했습니다.',
    '빌드업 축구를 합니다.',
    '블로그에 글을 올렸습니다.',
    '로그라이크 게임입니다.',
    '캐시미어 소재입니다.',
    '모델하우스를 둘러봤습니다.',
    '데이터를 정리했습니다.',
    '이슈가 2건 더 있습니다.',
    '도커피숍에서 만났습니다.',
    '폴더폰을 샀습니다.',
    '커밋먼트가 필요합니다.',
    '1분기 매출을 정리했습니다.',
  ]) {
    assert.deepEqual(caught(text, TERM_RULES), [], text);
  }
});

test('`term-exempt`에 적은 구절 안의 낱말은 잡지 않는다', () => {
  for (const text of ['푸시 알림을 껐습니다.', '분기별 실적을 냅니다.', '이번 분기 목표입니다.', '플러그인 하이브리드 차량입니다.']) {
    assert.deepEqual(caught(text, TERM_RULES), [], text);
  }
  /* 예외 구절 밖에서 다시 나오면 잡습니다. */
  assert.equal(caught('푸시 알림을 끈 뒤 main에 푸시했습니다.', ['transliteration']).length, 1);
  const own = parseRuleBlock('banned-transliteration: 테스트=test\nterm-exempt: 적성 테스트');
  assert.equal(checkText('적성 테스트를 봤습니다.', own, 'doc').length, 0);
  assert.equal(checkText('회귀 테스트를 봤습니다.', own, 'doc').length, 1);
});

test('한 자리에서 여러 항목이 맞으면 가장 긴 항목 하나만 잡는다', () => {
  assert.deepEqual(caught('로그인 화면을 고쳤습니다.', TERM_RULES).map((v) => v.detail.match(/"[^"]+"/)[0]), ['"로그인"']);
  /* 회사가 제공하는 기능의 이름은 그 화면에 나오는 대로 둡니다. */
  for (const name of ['카카오 로그인', '네이버 로그인', '구글 로그인', '애플 로그인']) assert.deepEqual(caught(`${name}을 사용하면 인증을 간편하게 처리할 수 있습니다.`, TERM_RULES), [], name);
  assert.deepEqual(caught('데이터베이스를 옮겼습니다.', TERM_RULES).map((v) => v.detail.match(/"[^"]+"/)[0]), ['"데이터베이스"']);
  /* `코드 리뷰`는 오류 항목이고 `리뷰`는 경고 항목이지만 같은 자리를 두 번 보고하지 않습니다. */
  assert.deepEqual(caught('코드 리뷰를 부탁드립니다.', TERM_RULES).map((v) => v.rule), ['transliteration']);
});

test('일반 뜻도 있는 음차와 일반 뜻과 겹치는 번역어는 경고로만 알린다', () => {
  for (const [text, rule] of [
    ['태그를 정리했습니다.', 'ambiguous-transliteration'],
    ['리뷰를 부탁드립니다.', 'ambiguous-transliteration'],
    ['보도자료를 배포했습니다.', 'loose-translation'],
    ['저장소에 올렸습니다.', 'loose-translation'],
    ['변경을 main에 병합했습니다.', 'loose-translation'],
    ['조건마다 분기를 나눴습니다.', 'loose-translation'],
  ]) {
    const found = checkText(text, RULES, 'doc');
    assert.ok(found.some((v) => v.rule === rule && v.severity === 'warning'), text);
    assert.equal(blockingViolations(found).length, 0, text);
  }
});

test('코드 블록, 인라인 코드, 따옴표 안에 쓴 음차는 잡지 않는다', () => {
  for (const text of [
    '아래를 확인합니다.\n```\n테스트 서버 로그\n```',
    '`테스트` 대신 `test`라고 씁니다.',
    '사용자가 "서버 점검"이라고 적었습니다.',
  ]) {
    assert.deepEqual(caught(text, TERM_RULES), [], text);
  }
});

test('도구에 넘기는 글과 답변에서는 IT 용어의 한글 음차를 경고로만 알린다', () => {
  /* 답변과 도구 입력에는 이용자 공지 초안이나 사용자가 준 글을 다듬은 결과가 들어 있을 때가 많습니다. */
  const answer = checkText('서버를 다시 띄웠습니다.', RULES, 'chat');
  assert.ok(answer.some((v) => v.rule === 'transliteration' && v.severity === 'warning'));
  assert.equal(blockingViolations(answer).length, 0);
  for (const [tool, input, target] of [
    ['AskUserQuestion', { questions: [{ question: '서버를 다시 띄울까요?' }] }, 'chat'],
    ['Agent', { prompt: '서버 점검 동안 로그인할 수 없다는 이용자 공지 초안을 써 주십시오.' }, 'doc'],
  ]) {
    const problems = checkToolCall(tool, input, RULES, target);
    assert.ok(problems.some((v) => v.rule === 'transliteration' && v.severity === 'warning'), tool);
    assert.equal(blockingViolations(problems).length, 0, tool);
  }
});

test('`chat-advisory-rules`를 비우면 답변에서도 음차를 오류로 보고한다', () => {
  const strict = { ...RULES, chatAdvisoryRules: [] };
  assert.equal(blockingViolations(checkText('서버를 다시 띄웠습니다.', strict, 'chat')).length, 1);
  /* 키가 없는 예전 규칙도 비운 것과 같습니다. */
  assert.deepEqual(parseRuleBlock('banned-transliteration: 서버=server').chatAdvisoryRules, []);
});

test('일반 독자가 읽는 글에는 IT 용어 표 규칙을 적용하지 않고 다른 규칙은 그대로 적용한다', () => {
  const notice = '<!-- korean-style: general-reader -->\n# 점검 안내\n\n서버 점검 동안 로그인할 수 없습니다. 배포는 내일 마칩니다.';
  assert.deepEqual(caught(notice, TERM_RULES), []);
  assert.ok(caught(`${notice}\n\n금번 일정은 따로 알립니다.`, ['hanja-word']).length > 0, '어려운 한자어 규칙은 그대로 적용합니다');
  /* 코드 블록 안에 적은 표시 줄은 이 파일이 일반 독자용이라는 뜻이 아닙니다. */
  assert.ok(caught('```\n<!-- korean-style: general-reader -->\n```\n\n서버 점검입니다.', ['transliteration']).length > 0);
  /* 경로 pattern으로도 정할 수 있습니다. */
  const globbed = { ...RULES, generalReaderGlobs: ['notices/**'] };
  assert.equal(checkText('서버 점검 동안 로그인할 수 없습니다.', globbed, 'doc', { path: 'notices/2026-11.md' }).length, 0);
  assert.ok(checkText('서버 점검 동안 로그인할 수 없습니다.', globbed, 'doc', { path: 'docs/a.md' }).length > 0);
  assert.equal(checkText('// 서버 점검 안내 문구입니다.\nconst a = 1;\n', globbed, 'comment', { path: 'notices/a.js' }).length, 0);
});

test('일반 독자용 파일에서 규칙을 끄는 방법은 처음 나온 음차의 설명 하나에만 덧붙이고 답변에서는 덧붙이지 않는다', () => {
  const doc = checkText('테스트와 서버와 로그를 봤습니다.', RULES, 'doc');
  assert.equal(doc.filter((v) => v.detail.includes('general-reader')).length, 1);
  assert.equal(checkText('테스트와 서버를 봤습니다.', RULES, 'chat').filter((v) => v.detail.includes('general-reader')).length, 0);
});

test('`loanword-spelling`과 IT 용어 표가 같은 낱말을 서로 다르게 고치라고 하지 않는다', () => {
  /* 개발자가 읽는 문서에서는 영어 원어 하나만 알립니다. */
  assert.deepEqual(checkText('워크플로우를 고쳤습니다.', RULES, 'doc').map((v) => v.rule), ['transliteration']);
  /* 일반 독자가 읽는 글과 코드 블록에서는 IT 용어 표 규칙이 꺼지므로 외래어 표기를 알립니다. */
  assert.deepEqual(checkText('<!-- korean-style: general-reader -->\n워크플로우를 고쳤습니다.', RULES, 'doc').map((v) => v.rule), ['loanword-spelling']);
  assert.deepEqual(checkText('아래를 봅니다.\n```\n워크플로우\n```', RULES, 'doc').map((v) => v.rule), ['loanword-spelling']);
  /* 답변에서는 음차가 경고이므로 틀린 표기는 계속 오류로 보고합니다. */
  assert.deepEqual(checkText('워크플로우를 고쳤습니다.', RULES, 'chat').map((v) => `${v.rule}/${v.severity}`).sort(), ['loanword-spelling/error', 'transliteration/warning']);
  /* 일반 뜻도 있는 음차는 경고이므로 틀린 표기를 함께 알립니다. */
  assert.deepEqual(checkText('타깃을 정했습니다.', RULES, 'doc').map((v) => v.rule).sort(), ['ambiguous-transliteration', 'loanword-spelling']);
});

/* ---------------------------------------------------------------------------  번역투 목록  --------------------------------------------------------------------------- */

test('정상 용법인 `~에 대한`, 경로를 뜻하는 `~을 통해`, 근거를 뜻하는 `~에 의해`, `말해지다`는 잡지 않는다', () => {
  for (const text of [
    '요청에 대한 응답 형식입니다.',
    '기존 model ID에 대한 요청은 그대로 처리합니다.',
    'VPN을 통해 사내망에 접속합니다.',
    '로그인은 SSO를 통하여 처리합니다.',
    '개인정보는 법에 의해 보호받습니다.',
    '이 요청은 약관에 의하여 거절됩니다.',
    '생각이나 이야기 따위가 말해지다.',
  ]) {
    assert.deepEqual(caught(text, ['translationese', 'double-passive']), [], text);
  }
});

test('업무 글에 더 알맞은 말이 있는 `~할 필요가 있다`, `에서의`, `~에 있어서`, 출처를 뜻하는 `~로부터`, 현재나 앞으로의 일을 말하는 `-게 되다`는 경고로 알린다', () => {
  for (const [text, advice] of [
    ['권한을 확인할 필요가 있습니다.', /`~해야 합니다`로 씁니다/],
    ['매장에서의 판매가 증가했습니다.', /`매장 판매`로 쓰고/],
    ['해외로의 진출을 준비합니다.', /`해외 진출`로 씁니다/],
    ['설계에 있어서 비용이 중요합니다.', /"~에서", "~할 때" 가운데 문맥에 맞는 말로/],
    ['API를 설계함에 있어 비용을 확인합니다.', /"~할 때"처럼/],
    ['거래처로부터 받은 계약서를 확인합니다.', /보낸 사람은 `~에게서`로 쓰고 출처는 `~에서`로 씁니다/],
    ['Server로부터 응답을 받습니다.', /출처는 `~에서`로 씁니다/],
    ['비용이 증가하게 됩니다.', /`-게 되다`를 빼고 씁니다/],
    ['설정을 변경하게 되면 알립니다.', /`-게 되다`를 빼고 씁니다/],
  ]) {
    const found = caught(text, ['translationese']);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'warning', text);
    assert.match(found[0].detail, advice, text);
  }
});

test('필요한지를 묻는 `~할 필요가 있는지`, 조건을 말하는 `~할 경우`, 무엇이 있다는 뜻의 `있어서`, 기준점을 뜻하는 `~로부터`, `하다`와 `지다`가 아닌 동사에 붙은 `-게 되었다`는 알리지 않는다', () => {
  for (const text of [
    '재시작할 필요가 있는지 확인합니다.', '오류가 발생할 경우에는 API로 확인합니다.', '승인이 필요할 경우 연락합니다.', '재고가 창고에 있어서 바로 보냈습니다.',
    '계약일로부터 7일 안에 반납합니다.', '수령일로부터 7일 내에 신고합니다.', '거래처에서 받은 계약서를 확인합니다.', 'v2로 옮기게 되었습니다.',
  ]) assert.deepEqual(caught(text, ['translationese']), [], text);
});

test('모임을 치른다는 뜻으로 쓴 `가지다`는 경고로 알리고 물건을 지니거나 관심을 두는 `가지다`는 알리지 않는다', () => {
  for (const text of ['어제 간담회를 가졌습니다.', '어제 설계 회의를 가졌습니다.', '오후에 간담회를 가집니다.']) {
    const found = caught(text, ['literal-verb']);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'warning', text);
    assert.match(found[0].detail, /"진행합니다"/, text);
  }
  for (const text of ['신분증을 가지고 오십시오.', '이 주제에 관심을 가졌습니다.', '어제 간담회를 진행했습니다.', '회의를 마쳤습니다.']) assert.deepEqual(caught(text, ['literal-verb', 'translationese']), [], text);
});

test('동작 명사에 붙은 `~을 통해`와 행위자를 붙인 `~에 의해`는 경고로 알린다', () => {
  const action = caught('cache 초기화 진행을 통해 해결했습니다.', ['translationese']);
  assert.equal(action.length, 1);
  assert.equal(action[0].severity, 'warning');
  const agent = caught('설정 값은 server에 의해 결정됩니다.', ['translationese']);
  assert.equal(agent.length, 1);
  assert.match(agent[0].detail, /번역투일 수 있습니다: "에 의해"\. .*능동문으로 수정합니다\. 근거를 뜻하는 말이면 수정하지 않습니다\./);
  /* 근거를 뜻하는 구절 밖에서 다시 나오면 잡습니다. */
  assert.equal(caught('법에 의해 보호받는 값을 server에 의해 지웁니다.', ['translationese']).length, 1);
});

test('`translationese-exempt`에 적은 구절은 규칙 문서에서 바꿀 수 있다', () => {
  const own = parseRuleBlock('translationese-patterns: 에 의해=~가\ntranslationese-exempt: 법에 의해');
  assert.equal(checkText('법에 의해 보호받습니다.', own, 'doc').length, 0);
  assert.equal(checkText('규정에 의해 보호받습니다.', own, 'doc').length, 1);
  assert.equal(checkText('규정에 의해 보호받습니다.', parseRuleBlock('translationese-patterns: 에 의해=~가'), 'doc').length, 1);
});

test('번역투 안내에서 대신 쓸 말이 여럿이면 따로 인용하고 test를 옮긴 `시험` 안내는 영어 원어를 권한다', () => {
  assert.match(caught('어떤 모양으로 정리할지 정합니다.', ['translationese'])[0].detail, /"어떻게", "어떤 형식으로" 가운데 문맥에 맞는 말로/);
  assert.match(caught('시험용 APK를 올렸습니다.', ['translationese'])[0].detail, /"test용"처럼/);
});

test('누가 했는지 밝히지 않은 `이루어지다`, 단정을 피하는 `~라고 할 수 있다`, `have`를 옮긴 `~을 가지다`는 경고로 알리고 정상 용법은 알리지 않는다', () => {
  for (const text of [
    '서류 검토가 이루어졌습니다.', '두 회사의 합의가 이루어졌습니다.', '점검이 이뤄지고 있습니다.', '표시 순서를 변경할 수가 있습니다.', '재고를 정리하는 데에 이틀이 걸렸습니다.', '추가 비용은 투자에 다름 아닙니다.', '비용이 증가할 수도 있을 것으로 보입니다.', '이 방식은 안전하다고 할 수 있습니다.', '가장 큰 원인이라고 볼 수 있습니다.', '두 제도는 서로 다른 목적을 가집니다.', '내일 도착할 수 있을 것으로 보입니다.', '가장 오래된 방식이라고 여겨집니다.',
  ]) {
    const found = caught(text, ['translationese']);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'warning', text);
  }
  for (const text of ['두 회사의 거래가 이루어졌습니다.', '횟수가 있습니다.', '변수가 있습니다.', '정리하는 데에만 이틀이 걸렸습니다.', '설치하는 데에는 10분이 걸립니다.', '많은 분이 관심을 가지는 주제입니다.', '문학의 갈래를 설명합니다.', '담당자라고 합니다.']) assert.deepEqual(caught(text, ['translationese']), [], text);
});

test('`translationese-patterns`의 한 항목에 여러 구절을 적으면 가장 앞에 나온 구절 하나만 알린다', () => {
  const own = parseRuleBlock('translationese-patterns: 에 입각하여|에 기초하여=에 따라');
  const found = checkText('규정에 기초하여 판단하고 지침에 입각하여 처리합니다.', own, 'doc').filter((v) => v.rule === 'translationese');
  assert.equal(found.length, 1);
  assert.match(found[0].detail, /"에 기초하여"\. "에 따라"처럼/);
});

/* ---------------------------------------------------------------------------  영어 표현을 그대로 옮긴 구절과 동사  --------------------------------------------------------------------------- */

test('영어 표현을 그대로 옮긴 구절은 활용형까지 찾아 경고하고 찾은 어절을 끝까지 보여 준다', () => {
  for (const [text, shown] of [
    ['설치를 성공적으로 완료했습니다.', '성공적으로 완료했습니다'], ['두 시스템이 매끄럽게 연동됩니다.', '매끄럽게 연동됩니다'], ['새로운 도전에 직면하였습니다.', '도전에 직면하였습니다'],
    ['이용자의 공감을 생성하는 문구입니다.', '공감을 생성하는'], ['새 제도가 큰 변화를 가져왔습니다.', '변화를 가져왔습니다'], ['점검 작업을 진행했습니다.', '점검 작업을 진행했습니다'],
    ['신규 고객을 더 많이 데려왔습니다.', '고객을 더 많이 데려왔습니다'], ['취약점을 닫았습니다.', '취약점을 닫았습니다'],
  ]) {
    const found = caught(text, ['literal-verb']);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'warning', text);
    assert.ok(found[0].detail.includes(JSON.stringify(shown)), `${text}: ${found[0].detail}`);
  }
});

test('영어의 형용사와 명사를 낱말 그대로 옮긴 `강력한 근거` 같은 구절과, 앞의 낱말을 동사로 쓰면 되는 `수정을 진행하다`도 경고로 알린다', () => {
  for (const [text, advice] of [
    ['담당자가 강력한 근거를 제시했습니다.', '무엇을 근거로 하는지 씁니다'], ['견고한 증거를 확보했습니다.', '무엇을 근거로 하는지 씁니다'], ['두 시스템의 매끄러운 연결을 확인했습니다.', '실제 동작을 씁니다'],
    ['비용과 품질의 섬세한 균형을 맞췄습니다.', '무엇을 고려했는지 씁니다'], ['이 장비는 업계의 게임 체인저입니다.', '무엇이 어떻게 달라졌는지 씁니다'], ['교육으로 역량을 키울 수 있었습니다.', '`~할 수 있었습니다`를 빼고'],
    ['설정 수정을 진행했습니다.', '앞의 낱말을 동사로 씁니다'], ['단체 예약을 수행했습니다.', '`예약합니다`처럼 동사로 씁니다'], ['새 제도가 피해를 가져왔습니다.', '무엇이 어떻게 달라지는지 씁니다'], ['새 요금제는 고객에게 혜택을 선사합니다.', '제공합니다'],
  ]) {
    const found = caught(text, ['literal-verb']);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'warning', text);
    assert.ok(found[0].detail.includes(advice), `${text}: ${found[0].detail}`);
  }
  for (const text of ['바람이 강력하게 불었습니다.', '근거를 제시했습니다.', '공사를 진행했습니다.', '회의를 진행했습니다.', '창문을 닫았습니다.', '설정을 수정했습니다.', '작업을 수행하는 agent입니다.']) assert.deepEqual(caught(text, ['literal-verb']), [], text);
});

test('겹쳐 쓴 조사, `~에 관하여`, 사물에 붙인 `-들`, `그것`과 `그녀`는 경고로 알리고 여러 사람을 가리키는 `-들`과 `앞으로의`는 알리지 않는다', () => {
  for (const text of ['자동화로의 전환을 준비합니다.', '측정 결과들을 정리했습니다.', '그것은 설정 파일입니다.', '그녀는 담당자입니다.', '수출에 관하여 논의했습니다.']) assert.equal(caught(text, ['translationese']).length, 1, text);
  for (const text of ['고객들에게 안내했습니다.', '학생들이 신청했습니다.', '앞으로의 일정을 공유합니다.', '경로의 권한을 확인합니다.', '측정 결과를 정리했습니다.']) assert.deepEqual(caught(text, ['translationese']), [], text);
});

test('원문 그대로 적어야 하는 책과 논문의 제목에서는 번역투와 직역 표현을 찾지 않는다', () => {
  const rules = ['translationese', 'literal-verb'];
  for (const text of ['「매장에서의 고객 응대」를 읽었습니다.', '『변화를 가져온 기업들』을 인용했습니다.']) assert.deepEqual(caught(text, rules), [], text);
  assert.equal(caught('「매장에서의 고객 응대」에서 매장에서의 판매를 다룹니다.', rules).length, 1, '제목 밖에 쓴 말은 알립니다');
  assert.equal(caught('"매장에서의 판매"라고 적었습니다.', rules).length, 1, '따옴표 안에 쓴 말은 알립니다');
});

test('한 글자 낱말로 시작하는 직역 표현은 다른 낱말의 끝 글자에서 찾지 않는다', () => {
  for (const text of ['문서를 끝까지 확인해 본 상태가 되었습니다.', '어제 센 결과를 적었습니다.']) assert.equal(caught(text, ['literal-verb']).length, 1, text);
  for (const text of ['초기화하면 기본 상태가 됩니다.', '반발이 거센 결과를 확인했습니다.']) assert.deepEqual(caught(text, ['literal-verb']), [], text);
});

test('같은 직역 표현이라도 함께 쓴 말에 어울리는 표현을 안내한다', () => {
  for (const [text, advice] of [
    ['교육으로 가능성을 해방합니다.', '확대합니다'], ['자동화로 생산성을 해방합니다.', '개선합니다'], ['회원만 혜택을 향유합니다.', '받습니다'], ['휴일의 여유를 향유합니다.', '누립니다'], ['효율을 선사하는 장비입니다.', '효율이 높아집니다'],
    ['이용자와 공감을 구축합니다.', '앞의 낱말을 동사로 씁니다'], ['새로운 경험을 빚습니다.', '무엇을 경험하는지 씁니다'], ['관련성 있는 정보를 모았습니다.', '꾸미는 말을 `상황에 맞는`'], ['심오한 통찰을 얻었습니다.', '무엇을 알게 되었는지 씁니다'],
  ]) {
    const found = caught(text, ['literal-verb']);
    assert.equal(found.length, 1, text);
    assert.ok(found[0].detail.includes(advice), `${text}: ${found[0].detail}`);
  }
});

test('같은 동사를 다른 목적어와 쓰거나 목적어와 동사 사이에 다른 절이 있으면 직역 표현으로 보지 않는다', () => {
  for (const text of [
    '표면을 매끄럽게 다듬었습니다.', '설정 파일을 가져왔습니다.', '도로 공사를 진행했습니다.', '사용자 경험을 최적화했습니다.', '창문을 닫았습니다.', '아이를 데려왔습니다.',
    '고객을 위해 전문가를 데려왔습니다.', '영향을 주려고 일부러 만드는 자료입니다.', '문제를 확인하면서 창을 닫았습니다.',
  ]) assert.deepEqual(caught(text, ['literal-verb']), [], text);
});

/* ---------------------------------------------------------------------------  `세다`  --------------------------------------------------------------------------- */

test('개수를 구하는 일을 `세다`로 쓴 문장은 경고로 알리고 문맥에 맞는 말을 고르게 한다', () => {
  for (const text of ['답변 수를 셉니다.', '글자를 하나씩 셌습니다.', '오류 건수를 셀 수 있습니다.', '항목을 세어 보니 열 개였습니다.', '요청은 매일 세는 값입니다.', '검사기가 센 값은 12입니다.']) {
    const found = caught(text, ['literal-verb']);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'warning', text);
    assert.match(found[0].detail, /"집계합니다", "계산합니다", "확인합니다" 가운데 문맥에 맞는 말로|"집계한", "계산한", "확인한" 가운데 문맥에 맞는 말로/, text);
  }
});

test('힘이 세다는 뜻의 `세다`, `셀 수 없이`, 수 관형사 `세`는 알리지 않는다', () => {
  for (const text of ['힘이 셉니다.', '바람이 세게 붑니다.', '고집이 센 편입니다.', '머리가 하얗게 셌습니다.', '셀 수 없이 많은 요청이 왔습니다.', '세 개를 골랐습니다.', '항목을 세 보고서로 나눴습니다.']) {
    assert.deepEqual(caught(text, ['literal-verb']), [], text);
  }
});

/* ---------------------------------------------------------------------------  `미루다`  --------------------------------------------------------------------------- */

test('나중으로 넘기는 일을 `미루다`로 쓴 문장은 경고로 알리고 보류나 연기로 고치게 한다', () => {
  for (const text of ['load balancer와 DNS record를 계속 미룹니다.', 'deploy를 다음 주로 미뤘습니다.', '삭제는 다음 정리 작업으로 미루겠습니다.', '결정을 미루고 다음 회의에서 다시 봅니다.', '일정이 한 주 미뤄졌습니다.', 'migration은 다음 release까지 미뤄 둡니다.', '그동안 이 정리 작업을 미루어 왔습니다.', '일정을 미뤄 주십시오.']) {
    const found = caught(text, ['literal-verb']);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'warning', text);
    assert.match(found[0].detail, /보류합니다.*연기합니다/, text);
  }
});

test('짐작한다는 뜻의 `미루어 보아`, `미뤄 보면`과 `미루나무`는 알리지 않는다', () => {
  for (const text of ['이 결과로 미루어 보아 cache가 원인입니다.', '앞의 log로 미뤄 보면 timeout입니다.', '그 수치로 미루어 짐작할 수 있습니다.', '강가에 미루나무가 서 있습니다.']) {
    assert.deepEqual(caught(text, ['literal-verb']), [], text);
  }
});

/* ---------------------------------------------------------------------------  `갈래`  --------------------------------------------------------------------------- */

test('병렬로 나눈 작업을 `갈래`로 부른 문장은 경고로 알리고 그 대상을 부르는 말로 고치게 한다', () => {
  /* 앞의 네 문장은 사용자가 이상하다고 알려 온 진행 보고의 문장과 같은 꼴입니다. */
  for (const text of ['Patch note를 올리는 일도 갈래에 넣겠습니다.', '관련 메모를 읽고 갈래 지시문을 씁니다.', '작업 갈래용 준비 script를 씁니다.', '갈래를 준비합니다.', '여덟 갈래가 아직 실행 중입니다.', '갈래별 결과를 모았습니다.']) {
    const found = caught(text, ['translationese']);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'warning', text);
    assert.match(found[0].detail, /"갈래"\. 병렬로 나눈 작업을 가리키면 subagent나 worktree처럼/, text);
  }
});

test('하나에서 갈라져 나간 부분을 뜻하는 `갈래`, 부사 `갈래갈래`, 인라인 코드 안의 `갈래`는 알리지 않는다', () => {
  for (const text of ['길이 두 갈래로 나뉩니다.', '등산로는 네 갈래로 나뉩니다.', '미해결 issue는 네 갈래로 나눕니다.', '길이 세 갈래로 갈라집니다.', '갈래가 나뉜 뒤로 따로 관리합니다.', '글의 갈래를 나눠 정리했습니다.', '종이가 갈래갈래 찢어졌습니다.', '`갈래` 대신 subagent라고 씁니다.']) {
    assert.deepEqual(caught(text, ['translationese', 'figurative']), [], text);
  }
});

test('원인이나 의견의 수를 `갈래`로 말한 문장은 비유 표현으로 알린다', () => {
  for (const text of ['원인이 두 갈래로 나뉩니다.', '의견이 세 갈래로 나뉩니다.']) {
    const found = caught(text, ['figurative']);
    assert.equal(found.length, 1, text);
    assert.equal(found[0].severity, 'warning', text);
  }
});

/* ---------------------------------------------------------------------------  격식 있는 문어체  --------------------------------------------------------------------------- */

test('한자 관형사와 어려운 한자어, 구어 표현은 경고로 알린다', () => {
  for (const [text, rule] of [
    ['익일 오전에 반영합니다.', 'hanja-word'],
    ['금번 변경을 정리했습니다.', 'hanja-word'],
    ['응답 속도를 제고합니다.', 'hanja-word'],
    ['두 값이 상이합니다.', 'hanja-word'],
    ['제반 사항을 확인합니다.', 'hanja-word'],
    ['소정의 양식으로 제출합니다.', 'hanja-word'],
    ['규정에 의거하여 처리합니다.', 'hanja-word'],
    ['본 PR은 오류를 고칩니다.', 'hanja-word'],
    ['이 함수는 타 module에서 호출합니다.', 'hanja-word'],
    ['동 함수를 다시 호출합니다.', 'hanja-word'],
    ['확인했구요 정리했습니다.', 'colloquial'],
    ['값이 비었길래 다시 넣었습니다.', 'colloquial'],
    ['응답이 되게 빠릅니다.', 'colloquial'],
    ['근데 값이 비었습니다.', 'colloquial'],
  ]) {
    const found = checkText(text, RULES, 'doc');
    assert.ok(found.some((v) => v.rule === rule && v.severity === 'warning'), text);
    assert.equal(blockingViolations(found).length, 0, text);
  }
});

test('관형사가 아닌 `본`, `타`, `동`, 업무 문서에서 쓰는 `향후`, 어려운 한자어와 글자만 겹치는 낱말, 다른 뜻의 `되게`는 알리지 않는다', () => {
  for (const text of [
    '앞에서 본 문서입니다.',
    '향후 일정을 정리했습니다.',
    '본인 확인을 마쳤습니다.',
    '본 적이 없습니다.',
    '불이 타는 냄새가 납니다.',
    '버스를 타 보니 편했습니다.',
    '점검 동안 기다립니다.',
    '세상이 바뀌었습니다.',
    '상이군인을 기렸습니다.',
    '그렇게 되게 하려면 설정을 바꿉니다.',
    '자동으로 실행되게 했습니다.',
  ]) {
    assert.deepEqual(caught(text, ['hanja-word', 'colloquial']), [], text);
  }
});

test('격식 있는 문어체에서 다른 말로 수정할 낱말은 조사가 붙어도 경고로 알리고 대신 쓸 말을 보여 준다', () => {
  for (const text of [
    '대기 날수가 지나면 다시 확인합니다.',
    '보존 날수는 30일입니다.',
    '경과한 날수를 계산합니다.',
    '이 값은 판정을 기다리는 날수입니다.',
    '실제로 거주한 날수에 비례해 지급합니다.',
    '| 대기 날수 | 3 |',
  ]) {
    for (const target of ['doc', 'chat']) {
      const found = caught(text, ['formal-word'], target);
      assert.equal(found.length, 1, `${target}: ${text}`);
      assert.equal(found[0].severity, 'warning', `${target}: ${text}`);
      assert.match(found[0].detail, /"날수" → "일수"/u, `${target}: ${text}`);
    }
  }
});

test('`-ㄹ수록`이 붙은 `날수록`, 띄어 쓴 `날 수`, `일수`, 인용과 코드 안의 `날수`는 알리지 않는다', () => {
  for (const text of [
    '차이가 날수록 경고를 자주 보냅니다.',
    '오류가 날 수 있습니다.',
    '대기 일수가 지나면 다시 확인합니다.',
    '오늘날 수요가 늘었습니다.',
    '담당자님이 "날수가 지났습니다"라고 하셨습니다.',
    '설정 이름의 `날수`를 고칩니다.',
    '예시는 다음과 같습니다.\n\n```text\n대기 날수가 지났습니다.\n```\n',
  ]) {
    assert.deepEqual(caught(text, ['formal-word']), [], text);
  }
});

test('같은 글에 `날수`가 여러 번 나와도 한 번만 알리고 `formal-words`를 비우면 알리지 않는다', () => {
  assert.equal(caught('대기 날수가 지나면 보존 날수를 줄입니다.', ['formal-word']).length, 1);
  const own = parseRuleBlock('formal-words:');
  assert.deepEqual(checkText('대기 날수가 지났습니다.', own, 'doc').filter((v) => v.rule === 'formal-word'), []);
});

test('`되풀이`, `까닭`, `잣대`처럼 문서에 더 알맞은 말이 있는 낱말은 대신 쓸 말을 보여 주고 `물음표`, `이중 잣대`처럼 다른 말이나 관용구에 든 낱말은 알리지 않는다', () => {
  for (const [text, word] of [
    ['같은 실수를 되풀이합니다.', '반복'], ['일정이 늦어진 까닭을 확인합니다.', '이유'], ['비가 온 까닭에 행사를 연기했습니다.', '~기 때문에'], ['업무에 보탬이 됩니다.', '도움'], ['같은 잣대로 심사했습니다.', '기준'],
    ['고객의 물음에 답했습니다.', '질문'], ['다음 걸음을 정합니다.', '다음 단계'], ['두루 확인했습니다.', '모두'], ['장비의 값어치를 확인합니다.', '가치'],
  ]) {
    const found = caught(text, ['formal-word']);
    assert.equal(found.length, 1, text);
    assert.ok(found[0].detail.includes(`"${word}"`), `${text}: ${found[0].detail}`);
  }
  for (const text of ['이중 잣대라는 지적이 있습니다.', '물음표를 삭제했습니다.', '까닭 없이 지연되었습니다.', '두루마리 휴지를 주문했습니다.', '내력벽을 철거했습니다.', '값어치를 하는 장비입니다.', '근거를 보탬으로써 설득력을 높입니다.', '아이가 다음 걸음을 내디뎠습니다.']) assert.deepEqual(caught(text, ['formal-word']), [], text);
});

test('`그 가운데`와 `두 답변`은 경고로 알리면서 대신 쓸 말을 보여 주고 위치를 뜻하는 `그 가운데`와 글자만 같은 다른 낱말은 알리지 않는다', () => {
  for (const [text, word] of [
    ['요청 4건이 실패했고 그 가운데 1건은 원인을 확인하지 못했습니다.', '그중'], ['그 가운데에는 만료된 항목도 있습니다.', '그중에는'], ['그 가운데서 하나만 남겼습니다.', '그중에서'], ['두 답변을 비교했습니다.', '두 가지 답변'],
  ]) {
    const found = caught(text, ['formal-word']);
    assert.equal(found.length, 1, text);
    assert.ok(found[0].detail.includes(`"${word}"`), `${text}: ${found[0].detail}`);
  }
  for (const text of ['원을 그리고 그 가운데에 점을 찍습니다.', '그 가운데 칸에 표를 넣습니다.', '그 가운데 있는 버튼을 누릅니다.', '오류 5건 가운데 3건을 수정했습니다.', '두 답변자의 의견이 다릅니다.', '질문에 모두 답변했습니다.']) assert.deepEqual(caught(text, ['formal-word']), [], text);
});

/* ---------------------------------------------------------------------------  보고서와 검토 의견의 용어  --------------------------------------------------------------------------- */

test('권장하는 뜻으로 쓴 `~는 편이 좋다`와 `~는 쪽이 낫다`는 경고로 알리고 위치를 뜻하는 `편`과 `쪽`은 알리지 않는다', () => {
  for (const text of ['견적을 먼저 비교하는 편이 좋습니다.', '국산 부품을 쓰는 쪽이 낫습니다.', '지금 계약하는 편이 나을 수 있습니다.']) {
    const found = caught(text, ['business-term']);
    assert.equal(found.length, 1, text);
    assert.match(found[0].detail, /~할 것을 권장합니다/, text);
  }
  for (const text of ['무대 뒤편이 좋습니다.', '창가 쪽이 좋습니다.', '이 방식이 더 좋습니다.']) assert.deepEqual(caught(text, ['business-term']), [], text);
});

test('보고서와 답변에 쓴 일상어는 경고로 알리고 계약서와 법령에 나오는 용어를 보여 준다', () => {
  /* 사용자는 보험 검토 보고서에 `배상할 돈`을 쓴 답변을 보여 주며 보고서에 쓸 단어가 아니라고 알려 왔습니다. */
  for (const [text, word] of [
    ['사고 피해자에게 배상할 돈을 보장하는 보험입니다.', '손해배상금'],
    ['거래처에서 받을 돈이 2,000만원입니다.', '미수금'],
    ['외상값을 회수하지 못했습니다.', '미수금'],
    ['계약을 먼저 끝내면 위약금을 물어내야 합니다.', '배상하다'],
    ['고객사가 맡긴 개인정보를 처리합니다.', '위탁한 개인정보'],
    ['상담은 맡은 회사가 진행합니다.', '수탁사'],
    ['보관 장비를 추가하면 돈이 더 듭니다.', '비용'],
    ['내년에 직원을 뽑을 예정입니다.', '채용하다'],
    ['지난달에 인원을 뽑았습니다.', '채용하다'],
    ['거래처에 위약금을 물어줬습니다.', '지급하다'],
    ['고객사가 맡긴 데이터를 보관합니다.', '위탁한 데이터'],
  ]) {
    for (const target of ['doc', 'chat']) {
      const found = caught(text, ['business-term'], target);
      assert.equal(found.length, 1, `${target}: ${text}`);
      assert.equal(found[0].severity, 'warning', `${target}: ${text}`);
      assert.ok(found[0].detail.includes(word), `${target}: ${found[0].detail}`);
    }
  }
});

test('정식 용어, 글자만 겹치는 말, agent에게 작업을 맡겼다는 문장, 인용과 코드, 일반 독자용 글에는 일상어 경고를 표시하지 않는다', () => {
  for (const text of [
    '손해배상금을 보장하는 보험입니다.',
    '위탁한 개인정보를 처리합니다.',
    'Main에서 돈 CI 결과를 확인했습니다.',
    'Agent에게 검토를 맡겼습니다.',
    'Agent에게 맡긴 일이 끝났습니다.',
    '문의로 물어주신 내용에 답변합니다.',
    '두 회사는 돈독한 관계를 유지합니다.',
    '점심으로 돈가스를 주문했습니다.',
    '표본을 뽑아 확인했습니다.',
    '고객이 "받을 돈이 있습니다"라고 문의했습니다.',
    '`배상할 돈`은 보고서에 쓰지 않습니다.',
  ]) assert.deepEqual(caught(text, ['business-term']), [], text);
  assert.deepEqual(caught('돌려받을 돈이 있으면 고객센터로 문의해 주십시오.', ['business-term'], 'doc', { generalReader: true }), []);
  assert.deepEqual(checkText('배상할 돈을 계산합니다.', parseRuleBlock('business-terms:'), 'doc').filter((v) => v.rule === 'business-term'), []);
});
