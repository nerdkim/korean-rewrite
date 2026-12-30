/* 글의 구성을 보는 규칙의 회귀 test입니다. 알려야 하는 글과 알리면 안 되는 글을 함께 둡니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkText } from '../scripts/lib/check.mjs';
import { loadRules, parseRuleBlock } from '../scripts/lib/rules.mjs';
import { reviewNotes } from '../scripts/hooks/pretooluse.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES = loadRules(join(ROOT, 'docs', 'rules.md'));

const caught = (text, rule, rules = RULES, target = 'doc', options = {}) => checkText(text, rules, target, options).filter((v) => v.rule === rule);
const passes = (rule, texts) => {
  for (const text of texts) assert.deepEqual(caught(text, rule), [], text);
};

const SENTENCES = ['재고를 확인했습니다.', '납품일은 다음 주입니다.', '비용은 표에 있습니다.', '담당자가 정해지지 않았습니다.', '견적을 다시 요청해야 합니다.'];
/* 문단마다 문장이 몇 개인지 정해 글을 만듭니다. */
const paragraphs = (...counts) => counts.map((count) => SENTENCES.slice(0, count).join(' ')).join('\n\n');

/* 길이가 비슷한 짧은 문장만 이어진 글입니다. */
const UNIFORM = '담당자가 견적서를 검토했습니다. 재고 목록도 새로 작성했습니다. 배송 업체에는 일정을 전달했습니다. 고객 두 곳은 납품일을 변경했습니다. 창고에는 빈 선반이 없습니다. 추가 장비는 다음 주에 도착합니다. 점검 결과는 표에 적었습니다. 남은 비용은 재무팀이 확인합니다.';

/* 이유와 조건을 이어 쓰고 문장 길이가 서로 다른 글입니다. */
const NATURAL = '견적서를 검토했습니다. 재고가 부족하면 납품일을 변경해야 하므로 창고 담당자에게 남은 수량을 먼저 확인했습니다. 배송 업체에는 아직 일정을 전달하지 않았습니다. 고객 두 곳은 공사가 끝나지 않아 납품일을 다음 달로 변경했습니다. 창고에는 빈 선반이 없습니다. 추가 장비가 도착하면 보관 공간을 두 배로 확대할 수 있습니다. 점검 결과는 표에 적었습니다. 남은 비용은 재무팀이 확인합니다.';

const COMMAS = '견적서는 두 곳에서, 재고는 한 곳에서 받았습니다. 재고가 부족하면, 납품일을 변경해야 하므로 창고 담당자에게 남은 수량을 먼저 확인했습니다. 업체에는, 일정을 전달했습니다. 고객 두 곳은 공사가 끝나지 않아, 납품일을 다음 달로 변경했습니다. 창고에는 빈 선반이 없습니다. 장비가 도착하면, 보관 공간을 두 배로 확대할 수 있습니다. 점검 결과는, 표에 적었습니다. 남은 비용은 재무팀이 확인합니다.';

const LISTS = '- 재고\n- 비용\n\n## 일정\n\n- 1차\n- 2차\n\n## 담당\n\n- 영업팀\n- 생산팀';

/* 규칙마다 알려야 하는 글과 그 규칙을 끄는 설정입니다. */
const SAMPLES = [
  ['uniform-sentence', UNIFORM, { uniformSentenceGap: 0 }],
  ['unlinked-sentence', UNIFORM, { minLinkedSentenceRatio: 0 }],
  ['comma-ratio', COMMAS, { maxCommaSentenceRatio: 0 }],
  ['same-ending', '견적서를 검토했습니다. 재고를 확인했습니다. 일정을 조정했습니다. 결과를 공유했습니다.', { maxSameEndings: 0 }],
  ['uniform-paragraph', paragraphs(3, 4, 3, 3, 4), { minUniformParagraphs: 0 }],
  ['obligation-ending', '재고를 확인해야 합니다.\n\n담당자는 견적을 요청해야 합니다.\n\n비용을 줄여야 합니다.', { maxObligationPer1k: 0 }],
  ['opener-run', '또한 비용이 증가했습니다.\n\n하지만 일정은 유지합니다.\n\n따라서 장비를 교체합니다.', { maxOpenerRun: 0 }],
  ['inline-numbering', '첫째, 재고를 확인합니다. 둘째, 견적을 받습니다. 셋째, 일정을 정합니다. 넷째, 결과를 공유합니다.', { maxInlineNumbers: 0 }],
  ['list-run', LISTS, { maxListRun: 0 }],
  ['heading-wording', '# 검토 결과\n\n## 비용이 증가했습니다\n\n본문입니다.\n\n## 재고가 부족합니다\n\n본문입니다.', { maxSentenceHeadings: 0 }],
  ['quote-emphasis', "이번 개편은 '속도'와 '품질'을 함께 봅니다. '신뢰'가 먼저이고 '비용'은 다음입니다. '협업'과 '책임'도 봅니다.", { maxQuotedEmphasis: 0 }],
  ['parenthetical-note', '비용이 증가했습니다(이는 장비를 추가했다는 뜻입니다). 일정은 같습니다(참고로 납품일은 다음 주입니다).', { maxParentheticalNotes: 0 }],
  ['noun-chain', '고객 문의 응답 지연 원인 분석 결과를 공유합니다.', { maxNounChain: 0 }],
  ['nested-modifier', '지난주에 요청한 자료를 받은 담당자가 작성한 보고서를 검토했습니다.', { maxNestedModifiers: 0 }],
  ['abstract-suffix-density', '안정성과 확장성을 확보하고 효율성을 높입니다. 체계적이고 전략적인 최적화로 생산성을 개선하며 유연성과 전문성, 차별성을 확보합니다. 표준화와 자동화로 신뢰성과 투명성을 높입니다.', { maxAbstractSuffixPer1k: 0 }],
  ['closing-adverb', '향후 개선할 예정입니다.', { closingAdverbs: new Map() }],
  ['mixed-register', '비용을 확인했습니다. 일정이 늦어졌다. 품질은 유지했다. 계획을 변경했습니다.', { minMixedRegisterSentences: 0 }],
  ['translated-quote', '창업자는 "Done is better than perfect"(완벽보다 완료가 낫다)라고 말했습니다. 책에는 "Make it work before you make it fast"(먼저 동작하게 만든다)라고 적었습니다.', { maxTranslatedQuotes: 0 }],
];
const NAMES = SAMPLES.map(([rule]) => rule);

test('글의 구성 규칙은 모두 경고로 한 번 알리고, 규칙 문서의 값을 0이나 빈 값으로 정하면 알리지 않는다', () => {
  for (const [rule, text, off] of SAMPLES) {
    const hits = caught(text, rule);
    assert.equal(hits.length, 1, `${rule}: ${text}`);
    assert.equal(hits[0].severity, 'warning', rule);
    assert.deepEqual(caught(text, rule, { ...RULES, ...off }), [], `${rule}: 값을 0으로 정하면 알리지 않아야 합니다`);
  }
});

test('글의 구성 규칙의 키가 없는 이전 규칙 문서를 쓰면 아무것도 알리지 않는다', () => {
  const old = parseRuleBlock('formal-words: 날수=일수');
  for (const [rule, text] of SAMPLES) assert.deepEqual(caught(text, rule, old), [], rule);
});

test('글의 구성 경고는 파일을 편집할 때 Claude에게 알리지만, 이 경고만으로 답변을 수정하게 하지는 않는다', () => {
  for (const rule of NAMES) {
    assert.ok(RULES.advisoryRules.includes(rule), rule);
    assert.ok(RULES.reviewRules.includes(rule), rule);
    assert.ok(!RULES.answerRewriteRules.includes(rule), rule);
  }
});

test('이유와 조건을 이어 쓰고 문장 길이가 다른 글에는 글의 구성에 관한 경고가 없다', () => {
  for (const rule of NAMES) assert.deepEqual(caught(NATURAL, rule), [], rule);
});

test('문장의 길이, 절을 이은 문장의 비율, 쉼표를 쓴 문장의 비율은 산문 문장이 여덟 개 이상인 글에서만 확인한다', () => {
  assert.match(caught(UNIFORM, 'unlinked-sentence')[0].detail, /절을 이은 문장의 비율이 0%로 기준 30%보다 낮습니다/);
  assert.match(caught(COMMAS, 'comma-ratio')[0].detail, /쉼표를 쓴 문장의 비율이 75%로 기준 50%보다 높습니다/);
  const firstSeven = (text) => text.split(/(?<=\.) /u).slice(0, 7).join(' ');
  for (const [rule, text] of [['uniform-sentence', UNIFORM], ['unlinked-sentence', UNIFORM], ['comma-ratio', COMMAS]]) assert.deepEqual(caught(firstSeven(text), rule), [], rule);
  /* 목록 항목과 표의 칸은 산문 문장으로 보지 않습니다. */
  passes('uniform-sentence', [UNIFORM.split(/(?<=\.) /u).map((sentence) => `- ${sentence}`).join('\n')]);
});

test('같은 말로 끝난 문장이 한 문단에 네 개 이상 이어지면 알리고, 종결 표현이 다르거나 문단이 나뉘면 알리지 않는다', () => {
  assert.match(caught('견적서를 검토했습니다. 재고를 확인했습니다. 일정을 조정했습니다. 결과를 공유했습니다.', 'same-ending')[0].detail, /"~했습니다"처럼 같은 말로 끝난 문장이 4개 이어졌습니다/);
  passes('same-ending', [
    '견적서를 검토했습니다. 재고를 확인했습니다. 일정을 조정했습니다.',
    '견적서를 검토했습니다. 재고가 부족합니다. 일정을 조정했습니다. 결과를 공유했습니다.',
    '견적서를 받았습니다. 재고가 줄었습니다. 일정을 정했습니다. 결과를 적었습니다.',
    '견적서를 검토했습니다. 재고를 확인했습니다.\n\n일정을 조정했습니다. 결과를 공유했습니다.',
  ]);
});

test('문단이 다섯 개 이상이고 모두 세 문장이나 네 문장일 때만 문단의 길이가 비슷하다고 알린다', () => {
  passes('uniform-paragraph', [paragraphs(3, 4, 3, 3), paragraphs(3, 4, 1, 3, 4), paragraphs(2, 2, 2, 2, 2)]);
});

test('`~해야 합니다`로 끝난 문단이 한 개이거나 `~해야 합니다`를 문단 가운데에 쓴 글은 알리지 않는다', () => {
  passes('obligation-ending', [
    '재고를 확인해야 합니다.\n\n담당자는 다음 주에 견적을 요청합니다.',
    '재고를 확인해야 합니다. 담당자는 김 과장입니다.\n\n견적을 요청해야 합니다. 기한은 금요일입니다.\n\n비용을 줄여야 합니다. 방법은 표에 있습니다.',
  ]);
});

test('접속 부사나 순서를 나타내는 말로 시작한 문단 사이에 다른 문단이 있으면 알리지 않는다', () => {
  passes('opener-run', ['또한 비용이 증가했습니다.\n\n일정은 유지합니다.\n\n따라서 장비를 교체합니다.', '먼저 재고를 확인합니다.\n\n우선순위는 표에 있습니다.\n\n또한 비용도 확인합니다.']);
});

test('문장 안에 번호를 둘 이상 붙여 나열하면 알리고, 번호를 하나만 쓴 문장과 `첫째` 같은 말을 세 번까지 쓴 문단은 알리지 않는다', () => {
  assert.equal(caught('이번에는 (1) 재고 확인, (2) 견적 요청, (3) 일정 조정을 진행합니다.', 'inline-numbering').length, 1);
  assert.equal(caught('이번에는 ① 재고 확인과 ② 견적 요청을 진행합니다.', 'inline-numbering').length, 1);
  passes('inline-numbering', ['첫째, 재고를 확인합니다. 둘째, 견적을 받습니다. 셋째, 일정을 정합니다.', '재고 확인(1)은 끝났고 3) 항목은 남았습니다.', '1. 재고를 확인합니다.\n2. 견적을 받습니다.\n3. 일정을 정합니다.\n4. 결과를 공유합니다.']);
});

test('문장마다 번호를 하나씩 붙이고 줄을 바꾸지 않은 문단을 알리고, 줄마다 번호를 붙인 글과 다른 항목을 가리키는 번호는 알리지 않는다', () => {
  for (const text of ['1) 비용이 낮습니다. 2) 관리가 쉽습니다. 3) 속도가 빠릅니다.', '점검 순서는 다음과 같습니다. ① 전원을 끕니다. ② 덮개를 엽니다.']) assert.equal(caught(text, 'inline-numbering').length, 1, text);
  passes('inline-numbering', ['1) 비용이 낮습니다.\n2) 관리가 쉽습니다.', '1)과 2)에 따라 결정했습니다. 3)은 제외했습니다.', '규정의 1)항을 확인했습니다. 2)항은 삭제했습니다.', '| 순서 | 내용 |\n| --- | --- |\n| 1) 재고 | 2) 비용 |']);
  passes('inline-numbering', ['문항 1)에는 이름을, 2)에는 연락처를 적습니다.', '1)안보다 2)안이 저렴합니다.', '1)로 정하고 2)도 검토합니다.', '> ① 신청서를 작성합니다.\n> ② 신청서를 제출합니다.', '**①** 신청서를 작성합니다.\n**②** 신청서를 제출합니다.']);
});

test('목록 앞에 무엇을 나열하는지 알리는 문장이 있는 글과 항목 사이를 빈 줄로 띄운 목록 하나는 목록만 이어진 글로 보지 않는다', () => {
  passes('list-run', [LISTS.replace('## 일정\n\n', '## 일정\n\n납품은 두 번으로 나눕니다.\n\n'), '- 재고\n\n- 비용\n\n- 일정\n\n- 담당', '- 재고\n  창고 두 곳의 수량입니다.\n- 비용']);
});

test('글의 순서만 알리는 제목과 문장으로 쓴 소제목을 알리고, 문서 맨 위의 `#` 제목과 질문으로 쓴 제목은 소제목으로 집계하지 않는다', () => {
  assert.match(caught('# 검토 결과\n\n본문입니다.\n\n## 결론\n\n본문입니다.', 'heading-wording')[0].detail, /글의 순서만 알리는 제목입니다: "결론"/);
  assert.equal(caught('# 검토 결과\n\n## 3. 마치며\n\n본문입니다.', 'heading-wording').length, 1);
  passes('heading-wording', ['# 비용이 증가했습니다\n\n## 재고가 부족합니다\n\n본문입니다.', '## 비용은 얼마입니까?\n\n본문입니다.\n\n## 언제 시작합니까?\n\n본문입니다.', '# 설치 방법\n\n## 결론을 쓰는 순서\n\n본문입니다.']);
});

test('강조하거나 대비하려고 쓴 따옴표를 알리고, 이름 하나에 여러 번 붙인 따옴표와 이동 경로는 알리지 않는다', () => {
  assert.equal(caught("'소유'에서 '공유'로 달라졌습니다. '판매'에서 '구독'으로 전환했습니다.", 'quote-emphasis').length, 1);
  assert.equal(caught('사업 방식을 소유에서 공유로, 판매에서 구독으로 전환했습니다.', 'quote-emphasis').length, 1);
  passes('quote-emphasis', [
    "'속도'라는 이름의 요금제입니다. '속도'를 신청하면 '속도'가 적용됩니다. '속도'의 가격은 같습니다. '속도'와 '기본'을 비교합니다. '속도'를 권장합니다.",
    '서울에서 대전으로, 대전에서 부산으로 이동합니다.',
    "'소유'에서 '공유'로 달라졌습니다.",
  ]);
  /* 쉼표를 붙인 따옴표도 강조로 봅니다. 다만, 값을 쉼표로 나열한 따옴표는 묶어서 하나로 계산합니다. */
  assert.equal(caught("이번 개편은 '속도'와 '품질', 그리고 '신뢰', 다음으로 '비용'과 '협업'을 봅니다.", 'quote-emphasis').length, 1);
  passes('quote-emphasis', ["상태 값은 '대기', '진행', '완료', '취소', '보류'입니다. '대기'는 처음 값이고 '완료'는 마지막 값입니다."]);
});

test('조사 없이 이은 명사가 네 개 이하이면 알리지 않고, `검토 결과 공유`처럼 정해진 구절은 낱말 하나로 계산한다', () => {
  assert.match(caught('고객 문의 응답 지연 원인 분석 결과를 공유합니다.', 'noun-chain')[0].detail, /"고객 문의 응답 지연 원인 분석 결과를"/);
  passes('noun-chain', ['고객 문의에 늦게 응답한 원인을 분석했습니다.', '고객 문의 응답 지연을 확인했습니다.', '1분기 매장 재고 검토 결과 공유 드립니다.', '재고, 비용, 일정, 인력, 장비를 확인했습니다.', '담당자가 어제 새로 받은 견적서를 확인했습니다.']);
});

test('꾸미는 말을 두 번 겹친 절과 `~한 뒤`처럼 꾸미는 말이 부사어가 된 절은 알리지 않는다', () => {
  assert.match(caught('지난주에 요청한 자료를 받은 담당자가 작성한 보고서를 검토했습니다.', 'nested-modifier')[0].detail, /3번 겹쳐 썼습니다: "요청한", "받은", "작성한"/);
  passes('nested-modifier', ['거래처에서 받은 계약서에 적힌 조건을 확인했습니다.', '점검을 마친 뒤 요청한 자료에 작성한 내용을 공유했습니다.', '담당자가 요청한 자료를 확인할 수 있는 폴더를 만들었습니다.']);
});

test('끝 글자만 같은 명사는 꾸미는 말로 집계하지 않고, 활용형이 다양한 동사와 붙여 쓴 합성어를 구별한다', () => {
  assert.equal(caught('거래처가 보낸 문서에 적힌 금액을 확인한 담당자가 답했습니다.', 'nested-modifier').length, 1);
  assert.equal(caught('시스템이 삭제한 파일을 복구할 담당자가 확인한 목록입니다.', 'nested-modifier').length, 1);
  passes('nested-modifier', [
    '접근권한 목록을 확인한 담당자가 보낸 문서입니다.', '유통기한 표시를 변경한 제품에 적힌 날짜입니다.', '관할 세무서가 보낸 문서에 적힌 금액입니다.', '이번 변경의 목적은 담당자가 작성한 문서에 적힌 금액을 수정하는 것입니다.',
    '비용을 많이 줄여야 담당자가 요청한 설비를 구매할 돈이 남습니다.', '요청한 문서나 작성한 표가 많은 글입니다.',
  ]);
});

test('`작성`, `변화`, `목적`처럼 끝 글자만 같은 낱말은 접미사를 붙인 말로 보지 않는다', () => {
  passes('abstract-suffix-density', ['작업 목적과 실적을 적었습니다. 변화가 큰 문화 사업을 구성했습니다. 문서를 작성하고 대화를 정리했습니다. 면적과 누적 수치도 적었습니다. 전화와 영화 목록을 완성했습니다. 특성과 음성 자료도 생성했습니다.']);
});

test('할 일을 알리는 문장에 시점 없이 쓴 부사만 알리고, 명사를 꾸미거나 기간을 밝히거나 지금과 비교한 말은 알리지 않는다', () => {
  for (const text of ['향후 개선할 예정입니다.', '앞으로 지점을 더 열 계획입니다.', '중장기적으로 지점을 확대할 계획입니다.', '보고서는 향후 자동으로 작성하겠습니다.', '향후 5개 지점을 추가할 예정입니다.', '향후 접근 권한 문제를 검토할 예정입니다.', '향후 관할 세무서에 신고할 예정입니다.']) assert.equal(caught(text, 'closing-adverb').length, 1, text);
  passes('closing-adverb', [
    '3월에 지점을 추가할 예정입니다.', '향후 일정을 공유합니다.', '앞으로의 일정을 공유합니다.', '앞으로 할 일을 공유합니다.', '앞으로 두 번 더 점검합니다.', '앞으로 6개월 동안 지점을 두 곳 추가할 예정입니다.',
    '지금은 한 곳에서만 받습니다. 향후 세 곳에서 받을 예정입니다.', '향후 접수되는 문의는 고객센터가 처리할 예정입니다.', '향후 번역할 문서는 담당자가 정할 예정입니다.', '향후 확인한 결과는 공유할 예정입니다.', '향후 보낼 자료는 담당자가 정할 예정입니다.', '향후 1~2년 안에 지점을 추가할 예정입니다.', '향후 두세 달 동안 확인할 예정입니다.', '고객 앞으로 발송할 예정입니다.', '문 앞으로 이동할 계획입니다.', '앞으로 고려해 주시면 좋겠습니다.', '앞으로 잘 부탁드립니다.', '고객이 "향후 개선할 예정입니다"라고 적었습니다.',
  ]);
});

/* 문장이 일곱 개인 글입니다. 뒤에 한 문장을 추가하면 글의 뒷부분에서 전망을 말한 문장을 찾습니다. */
const COURSE = '온라인 강의 시장이 커지고 있습니다. 작년에는 이용자가 두 배로 늘었습니다. 강의 수도 함께 늘었지만 수강을 마친 사람은 적었습니다. 업체는 할인 행사로 이용자를 모았습니다. 할인이 끝나면 이용자가 줄었습니다. 강사의 수입도 줄었습니다. 일부 업체는 상담 기능을 추가했습니다.';

test('글의 뒷부분에서 시점이나 조건 없이 전망을 말한 문장을 알리고, 기간이나 조건을 밝힌 문장, 지금과 비교한 문장, 요청하는 문장, 글의 앞부분에 쓴 문장은 알리지 않는다', () => {
  const body = COURSE;
  for (const last of ['향후 경쟁의 핵심은 강의 수가 아니라 품질에 있습니다.', '중장기적으로는 상담 기능이 경쟁력이 됩니다.', '앞으로 강의 품질이 더 중요해집니다.', '향후 화면 구성이 경쟁력이 됩니다.', '향후 비용 측면 부담이 커집니다.', '향후 강의 시장은 더 커질 것이다.']) {
    assert.equal(caught(`${body} ${last}`, 'closing-adverb').length, 1, last);
    assert.deepEqual(caught(`${body} ${last}`, 'closing-adverb', { ...RULES, closingAdverbTailRatio: 0 }), [], last);
  }
  passes('closing-adverb', [
    ...['향후 일정은 표에 있습니다.', '향후 3개월 동안 할인을 중단합니다.', '향후 이용자가 증가하면 강의를 추가합니다.', '앞으로 자료를 함께 보내 주십시오.', '현재는 두 곳이지만 향후 다섯 곳이 됩니다.'].map((last) => `${body} ${last}`),
    `향후 경쟁의 핵심은 강의 수가 아니라 품질에 있습니다. ${body}`,
    /* 바로 앞 문장에 `현재`가 있으면 지금과 비교한 문장입니다. */
    `${body} 현재는 강의 수로 경쟁합니다. 향후 경쟁의 핵심은 품질입니다.`,
  ]);
});

test('절차를 알리는 문장, 시점을 밝힌 문장, 부사가 명사를 꾸미는 문장은 전망으로 보지 않고, 할 일을 알리는 문장은 한 번만 알린다', () => {
  passes('closing-adverb', [
    '앞으로 모든 신청은 새 양식으로 접수합니다.', '향후 변경 사항은 공지로 안내합니다.', '향후 발생하는 문의는 총무팀에서 처리합니다.', '앞으로 매주 월요일에 결과를 알립니다.', '앞으로 매주 월요일이 휴무일입니다.', '향후 발생하는 비용은 고객 부담입니다.', '앞으로 내년에는 이용자가 더 많아집니다.', '앞으로 신청은 홈페이지에서 할 수 있습니다.',
  ].map((last) => `${COURSE} ${last}`));
  assert.equal(caught(`${COURSE} 향후 상담 기능을 확대할 예정입니다.`, 'closing-adverb').length, 1);
  assert.equal(caught(`${COURSE} 향후 상담 기능을 확대할 예정입니다. 향후 경쟁의 핵심은 품질입니다.`, 'closing-adverb').length, 2, '한 줄에 쓴 두 문장을 따로 알립니다');
});

test('말투를 섞어 쓴 글을 알리고, 인용한 말이나 목록만 해라체인 글과 해라체 문장이 하나뿐인 글은 알리지 않는다', () => {
  assert.match(caught('비용을 확인했습니다. 일정이 늦어졌다. 품질은 유지했다. 계획을 변경했습니다.', 'mixed-register')[0].detail, /합니다체나 해요체로 끝낸 문장 2개와 해라체로 끝낸 문장 2개를 섞어 썼습니다/);
  assert.match(caught('비용을 확인했습니다. 계획을 변경했습니다. 표를 다시 보내줘.', 'mixed-register')[0].detail, /반말로 끝낸 문장을 섞어 썼습니다: "~보내줘"/);
  passes('mixed-register', [
    '비용을 확인했습니다. 일정이 늦어졌다. 계획을 변경했습니다.', '고객이 "비용이 늘었다. 일정도 늦어졌다."라고 적었습니다. 내용을 확인했습니다.', '설정을 변경했습니다. 결과를 확인했습니다.\n\n- 비용이 늘었다.\n- 일정이 늦어졌다.',
    '원인은 설정이 아닙니다. 올해 일정은 표에 있습니다. 확인이 필요.', '비용이 늘었다. 일정이 늦어졌다. 담당자를 정했다.',
  ]);
  for (const last of ['내일 다시 보낼게.', '이제 됐어.', '메일도 보냈어.', '화면도 봤어!']) assert.equal(caught(`비용을 확인했습니다. 계획을 변경했습니다. ${last}`, 'mixed-register').length, 1, last);
  assert.equal(caught('원인은 설정이 아니다. 담당자도 아니다. 비용을 확인했죠. 계획도 변경했죠.', 'mixed-register').length, 1);
});

test('끝 글자만 같은 명사와 조사, 숫자로 끝난 문장, 둥근 작은따옴표로 인용한 말은 다른 말투로 보지 않는다', () => {
  passes('mixed-register', [
    '비용이 늘었다. 일정이 늦어졌다. 하루 소요. 이틀 소요.', '비용이 늘었다. 일정이 늦어졌다. 확인이 필요. 품질이 중요.',
    '비용을 확인했습니다. 계획을 변경했습니다. 배송지는 캐나다. 할인율은 회사마다 3~5%.', '비용을 확인했습니다. 계획을 변경했습니다. 본문은 짧게, 제목은 길게.',
    '비용을 확인했습니다. 고객이 ‘주문을 취소했다. 환불도 받았다. 이제 됐어.’라고 적었습니다. 담당자가 답했습니다.',
  ]);
  /* 사용자가 답변의 말투를 정했으면 알리지 않습니다. */
  assert.deepEqual(caught('비용을 확인했습니다. 일정이 늦어졌다. 품질은 유지했다. 계획을 변경했습니다.', 'mixed-register', RULES, 'chat', { anyRegister: true }), []);
});

test('영어 문장과 번역을 함께 적은 인용이 두 개 이상이면 알리고, 인용 하나와 화면 이름의 번역은 알리지 않는다', () => {
  assert.equal(caught('보고서는 "The future is already here"라고 적었습니다. 이는 미래가 이미 와 있다는 뜻입니다. 끝에는 "완벽보다 완료가 낫다"(Done is better than perfect)라고 썼습니다.', 'translated-quote').length, 1);
  assert.equal(caught("창업자는 'Don't repeat what you know'(아는 것을 반복하지 않는다)라고 말했습니다. 책에는 ‘By 2030 half of all jobs will change’(2030년까지 일자리의 절반이 바뀐다)라고 적혀 있습니다.", 'translated-quote').length, 1);
  passes('translated-quote', ['창업자는 "Done is better than perfect"(완벽보다 완료가 낫다)라고 말했습니다.', '"Save as"(다른 이름으로 저장)를 누르고 "Show versions"(버전 표시)를 선택합니다.', "'Don't save'(저장 안 함)를 누르고 'Save as'(다른 이름으로 저장)를 선택합니다."]);
});

test('괄호 안에 약어를 반복해 덧붙이거나 여러 용어에 영어를 덧붙인 글을 알리고, 단위, 직책, 나라 코드, 표에 쓴 영어는 알리지 않는다', () => {
  for (const [term, particle] of [['인공지능(AI)', '은'], ['사물인터넷(IoT)', '은'], ['서비스형 소프트웨어(SaaS)', '는'], ['쿠버네티스(K8s)', '는'], ['제품 관리자(PM)', '는'], ['정보기술(IT)', '은']]) {
    assert.equal(caught(`${term}${particle} 새로 생겼습니다. ${term}${particle} 비쌉니다.`, 'repeated-gloss').length, 1, term);
  }
  passes('repeated-gloss', ['전송 속도(Mbps)', '회전 속도(rpm)', '화면 속도(fps)', '처리량(TPS)', '홍길동(PM)', '한국(KR)', '한국어(KO)'].map((term) => `${term}를 확인했습니다. ${term}는 표에 있습니다.`));
  passes('repeated-gloss', ['| 필드 | 설명 |\n| --- | --- |\n| 이름(name) | 이용자 이름 |\n| 나이(age) | 이용자 나이 |\n| 주소(address) | 이용자 주소 |\n| 번호(phone) | 이용자 전화번호 |']);
  const crowded = '인공지능(AI)과 거대언어모델(LLM), 검색 증강 생성(RAG), 미세 조정(fine-tuning)을 비교했습니다.';
  assert.match(caught(crowded, 'repeated-gloss')[0].detail, /영어를 덧붙인 용어가 4개로 이 길이의 글에 허용한 3개보다 많습니다/);
  assert.deepEqual(caught(crowded, 'repeated-gloss', { ...RULES, maxEnglishGlossPer1k: 0 }), []);
  passes('repeated-gloss', ['인공지능(AI)은 빠릅니다. 이 AI는 비쌉니다.', '금액(KRW)을 적었습니다. 금액(KRW)은 세금을 뺀 값입니다.', '응답 시간(ms)은 짧습니다. 응답 시간(ms)을 다시 측정했습니다.', '| 이름 | 담당 |\n| --- | --- |\n| 인공지능(AI) | 개발팀 |\n| 인공지능(AI) | 운영팀 |']);
});

test('문장마다 연결 어미 뒤에 쉼표를 찍은 짧은 글을 알리고, 한 문장에서 절을 나열한 쉼표는 알리지 않는다', () => {
  assert.equal(caught('기술은 빠르게 발전하지만, 업체의 대응은 늦습니다. 자료를 정리하고, 결과를 확인합니다. 비용이 낮아지면서, 이용자가 늘었습니다. 속도가 빠르며, 관리가 쉽습니다.', 'comma-after-connective').length, 1);
  passes('comma-after-connective', ['상태를 되돌리고, 표시를 찍고, 기록을 남기고, 결과를 확인하고, 다음 요청을 기다립니다.', '기술은 빠르게 발전하지만, 업체의 대응은 늦습니다. 자료를 정리하고 결과를 확인합니다.']);
  /* 목록 항목이나 문단이 다르면 가까이 있는 쉼표도 나열로 보지 않습니다. */
  const items = ['값을 읽고, 저장합니다', '값이 비면, 건너뜁니다', '표를 만들고, 올립니다', '창을 닫으면, 끝납니다', '글을 쓰고, 보냅니다'];
  for (const text of [items.map((item) => `- ${item}`).join('\n'), items.map((item, i) => `${i + 1}. ${item}`).join('\n'), items.join('\n\n')]) assert.equal(caught(text, 'comma-after-connective').length, 1, text);
});

test('코드 블록에 옮긴 예문에는 글의 구성 규칙을 적용하지 않는다', () => {
  for (const [rule, text] of [...SAMPLES, ['repeated-gloss', '인공지능(AI)과 거대언어모델(LLM), 검색 증강 생성(RAG), 미세 조정(fine-tuning)을 비교했습니다.'], ['closing-adverb', `${COURSE} 향후 경쟁의 핵심은 품질입니다.`]]) {
    assert.equal(caught(text, rule).length, 1, `${rule}: 코드 블록 밖에서는 알립니다`);
    assert.deepEqual(caught(`설정 예시입니다.\n\n\`\`\`text\n${text}\n\`\`\`\n`, rule), [], rule);
  }
});

test('소스 주석에는 번호를 붙인 나열, 명사 나열, 겹쳐 쓴 꾸미는 말, 시점 없는 부사를 찾는 규칙만 적용한다', () => {
  const comment = (text) => text.split('\n').map((line) => `// ${line}`.trimEnd()).join('\n');
  const inComment = (rule, text) => checkText(comment(text), RULES, 'comment', { path: 'src/a.mjs' }).filter((v) => v.rule === rule).length;
  for (const [rule, text] of SAMPLES) {
    const applied = ['inline-numbering', 'noun-chain', 'nested-modifier', 'closing-adverb'].includes(rule);
    assert.equal(inComment(rule, text), applied ? 1 : 0, rule);
  }
});

test('문서를 편집하면 편집하기 전에 없던 글 구성 경고만 알린다', () => {
  const notes = (before, after) => reviewNotes(before, after, RULES, 'doc', 'docs/a.md').map((v) => v.rule);
  const two = LISTS.split('\n\n## 담당')[0];
  assert.deepEqual(notes(two, LISTS), ['list-run'], '이번 편집으로 목록 세 개가 이어졌습니다');
  assert.deepEqual(notes(LISTS, LISTS.replace('- 비용', '- 비용\n- 인력')), [], '편집하기 전부터 목록만 이어진 글입니다');
  assert.deepEqual(notes('', LISTS), ['list-run'], '새 파일입니다');
  /* 용어에 반복해 덧붙인 영어와 연결 어미 뒤에 자주 찍은 쉼표도 편집할 때 알립니다. */
  const gloss = '재현율(recall)을 측정했습니다. 재현율(recall)은 0.8입니다.';
  assert.deepEqual(notes('', gloss), ['repeated-gloss']);
  assert.deepEqual(notes(gloss, `${gloss}\n\n결과는 표에 있습니다.`), []);
  const commas = '기술은 빠르게 발전하지만, 업체의 대응은 늦습니다. 자료를 정리하고, 결과를 확인합니다. 비용이 낮아지면서, 이용자가 늘었습니다. 속도가 빠르며, 관리가 쉽습니다.';
  assert.deepEqual(notes('', commas), ['comma-after-connective']);
  assert.deepEqual(notes(commas, `${commas}\n\n결과는 표에 있습니다.`), []);
  /* 쉼표의 빈도는 편집한 문단이 아니라 파일 전체로 계산합니다. */
  const long = Array.from({ length: 12 }, () => NATURAL).join('\n\n');
  assert.deepEqual(caught(`${long}\n\n${commas}`, 'comma-after-connective'), []);
  assert.ok(!notes(long, `${long}\n\n${commas}`).includes('comma-after-connective'), '파일 전체에서는 한도를 넘지 않습니다');
});
