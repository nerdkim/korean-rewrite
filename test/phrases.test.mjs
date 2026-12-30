/* `figurative`, `cliche`, `repeated-phrase` 규칙과 낱말 표의 표기를 확인하고, 정규 표현식을 필요할 때만 만드는지 확인하는 회귀 test입니다. 잡아야 할 문장과 잡으면 안 되는 문장을 함께 둡니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadRules, parseRuleBlock } from '../scripts/lib/rules.mjs';
import { checkText } from '../scripts/lib/check.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES = loadRules(join(ROOT, 'docs', 'rules.md'));
const PHRASE_RULES = ['figurative', 'cliche', 'repeated-phrase'];

const caught = (text, rule, rules = RULES, target = 'doc', options = {}) => checkText(text, rules, target, options).filter((v) => v.rule === rule);

/* `block`에 적은 규칙으로 글을 검사하고 찾은 구절만 돌려줍니다. */
const found = (block, text, rule = 'figurative') => caught(text, rule, parseRuleBlock(block)).map((v) => /"([^"]+)"/u.exec(v.detail)[1]);

/* ---------------------------------------------------------------------------  비유 표현  --------------------------------------------------------------------------- */

test('업무 글에 쓴 비유 표현은 활용형까지 찾아 경고하고 대신 쓸 말을 보여 준다', () => {
  for (const [text, advice] of [
    ['이 보험이 소상공인의 버팀목이 되었습니다.', '기반'],
    ['신제품이 매출 회복의 발판이 되었습니다.', '기반이 되다'],
    ['승인 절차가 출시의 발목을 잡고 있습니다.', '지연시키다'],
    ['이 지표를 의사 결정의 나침반으로 삼습니다.', '기준'],
    ['고객의 렌즈로 화면을 다시 검토했습니다.', '관점'],
    ['세 부서의 일정이 맞물려 납품이 늦어졌습니다.', '함께 영향을 주다'],
    ['향후 3년의 청사진을 발표했습니다.', '계획'],
    ['매출이 2분기부터 천장에 부딪혔습니다.', '한계에 이르다'],
    ['사내 메신저가 업무 문화에 뿌리내렸습니다.', '정착하다'],
    ['수작업 정산에는 품이 많이 듭니다.', '작업 시간이 많이 걸리다'],
    ['자동 정산에는 품이 적게 듭니다.', '작업 시간이 적게 걸리다'],
    ['조직의 북극성이 되는 지표를 정했습니다.', '기준'],
    ['비용 증가의 주범은 사용하지 않는 disk입니다.', '원인'],
    ['AI의 약속을 검증했습니다.', '기대 효과'],
    ['Log가 원인을 말해 줍니다.', '확인할 수 있습니다'],
    ['오류율이 새벽에 튀었습니다.', '급증하다'],
    ['신제품 매출이 천장을 뚫었습니다.', '이전 최고치를 넘다'],
    ['자금 운용에 적신호가 켜졌습니다.', '무엇이 위험한지 씁니다'],
    ['배차는 데이터로 굴러갑니다.', '데이터에 따라 운영되다'],
  ]) {
    for (const target of ['doc', 'chat', 'commit']) {
      const hits = caught(text, 'figurative', RULES, target);
      assert.equal(hits.length, 1, `${target}: ${text}`);
      assert.equal(hits[0].severity, 'warning', `${target}: ${text}`);
      assert.ok(hits[0].detail.includes(advice), `${text}: ${hits[0].detail}`);
    }
  }
});

test('글자 그대로의 뜻으로 쓴 말과 인용하거나 코드로 적은 말은 비유 표현으로 보지 않는다', () => {
  for (const text of [
    '카메라의 렌즈를 교체했습니다.',
    '톱니바퀴가 맞물려 돌아가지 않습니다.',
    '창고 건물이 도로와 맞닿아 있습니다.',
    '그래프의 두 축에 단위를 적었습니다.',
    '회의실 천장에 조명을 달았습니다.',
    '배낭을 짊어지고 산을 올랐습니다.',
    '기둥이 떠받치는 하중을 계산했습니다.',
    '식물이 뿌리를 내리는 데 3주가 걸립니다.',
    '사진을 겹쳐 보면 차이가 보입니다.',
    '공이 튀는 높이를 측정했습니다.',
    '이 책은 쉽게 읽힙니다.',
    '벽에 기댄 사다리를 치웠습니다.',
    '현관 앞의 디딤돌이 미끄럽습니다.',
    '아이를 데려왔습니다.',
    '온 길을 되짚어 돌아갑니다.',
    '음식을 곱씹어 먹었습니다.',
    '사용자가 "버팀목이 되어 달라"고 적었습니다.',
    '`버팀목이 되다`는 비유 표현의 예입니다.',
    '아래 log를 확인합니다.\n```\n이 제도가 버팀목이 되었습니다\n```',
  ]) assert.deepEqual(caught(text, 'figurative'), [], text);
});

test('비유에도 쓰는 낱말은 업무의 내용과 함께 쓰면 비유 표현으로 알리고, 글자 그대로의 뜻으로 쓴 문장에서는 알리지 않는다', () => {
  for (const [figurative, advice, literal] of [
    ['조직의 여정을 정리했습니다.', '과정', '서울에서 부산까지의 여행 여정을 정리했습니다.'],
    ['이 사업은 회사의 닻입니다.', '기준', '배가 항구에 닻을 내렸습니다.'],
    ['두 부서의 틈을 메웠습니다.', '차이를 줄이다', '창문 틈을 막았습니다.'],
    ['고객 응대의 온도가 다릅니다.', '반응이 다르다', '보관 온도가 다릅니다.'],
    ['업무 방식의 문법이 바뀌었습니다.', '방식이 달라지다', 'Python 문법이 바뀌었습니다.'],
    ['비용 절감에 기대어 결정했습니다.', '의존하다', '벽에 기댄 사다리를 치웠습니다.'],
    ['회사가 새 사업의 문을 열었습니다.', '할 수 있게 하다', '매장의 문을 열었습니다.'],
    ['이 기능은 이용자의 삶에 온기를 더합니다.', '무엇이 어떻게 도움이 되는지', '난로의 온기가 남아 있습니다.'],
    ['매출이 흔들렸습니다.', '변동하다', '지진으로 건물이 흔들렸습니다.'],
    ['지표가 새벽에 튀었습니다.', '급증하다', '공이 튀었습니다.'],
    ['자료를 파고들어 원인을 확인했습니다.', '자세히 분석하다', '피부를 파고드는 가시를 뺐습니다.'],
    ['사업을 세 축으로 나누었습니다.', '실제로 가리키는 대상', '그래프의 두 축에 단위를 적었습니다.'],
    ['API 계약을 변경했습니다.', '입력 형식', '거래처와 API 이용 계약을 체결했습니다.'],
    ['이름의 무게를 느꼈습니다.', '중요성', '상자의 무게를 측정했습니다.'],
    ['원인이 두 갈래로 나뉩니다.', '몇 가지인지', '등산로는 네 갈래로 나뉩니다.'],
    ['성패는 여기서 갈립니다.', '여기에 따라 달라지다', '길이 여기서 갈립니다.'],
  ]) {
    const hits = caught(figurative, 'figurative');
    assert.equal(hits.length, 1, figurative);
    assert.ok(hits[0].detail.includes(advice), `${figurative}: ${hits[0].detail}`);
    assert.deepEqual(caught(literal, 'figurative'), [], literal);
  }
});

test('업무에서 쓰는 용어는 비유 표현으로 보지 않고, 비유 표현과 글자만 겹치는 말도 알리지 않는다', () => {
  for (const text of [
    '사용자 여정을 표로 정리했습니다.', '이 자리는 신입 사원을 소개하는 자리입니다.', '조사도 받침에 맞춰 변경합니다.', '동시에 시작한 두 작업이 충돌했습니다.', '두 제품은 결이 다릅니다.', '질문을 정리했습니다.', '천장 높이를 측정했습니다.',
  ]) assert.deepEqual(caught(text, 'figurative'), [], text);
});

/* ---------------------------------------------------------------------------  상투적인 표현  --------------------------------------------------------------------------- */

test('새 정보 없이 습관처럼 쓰는 표현과 문장 틀은 경고하고 무엇을 써야 하는지 안내한다', () => {
  for (const [text, advice] of [
    ['핵심은 재고를 줄이는 것입니다.', '내용을 바로 씁니다'],
    ['이 결과는 사전 점검의 중요성을 보여 줍니다.', '무엇을 알 수 있는지'],
    ['이제는 일정을 조정할 때입니다.', '누가 무엇을 해야 하는지'],
    ['이 사업은 단순한 할인 행사를 넘어 지역 경제를 살립니다.', '실제로 하는 일'],
    ['여실히 드러난 문제입니다.', '분명히'],
    ['결론적으로, 일정을 연기해야 합니다.', '문장째 삭제합니다'],
    ['이번 결과가 시사하는 바가 큽니다.', '무엇을 알 수 있는지'],
    ['보안 점검은 매우 중요합니다.', '근거'],
    ['혁신적인 기능을 추가했습니다.', '수치나 사실'],
    ['어쩌면 설정 오류일지도 모릅니다.', '추정이면 근거'],
    ['이 글에서는 설치 방법을 알아보겠습니다.', '본문을 바로 씁니다'],
    ['이것이 우리가 일정을 연기한 이유입니다.', '그래서'],
    ['이유는 명확합니다.', '이유나 할 일을 바로 씁니다'],
    ['비용이 감소했다는 것을 의미합니다.', '앞 문장과 합칩니다'],
    ['제도는 이용자에게 새로운 기회를 제공합니다.', '누가 무엇을 할 수 있게 되는지'],
    ['문제는 인력이 부족하다는 점에 있습니다.', '빼고 내용을 바로 씁니다'],
    ['더 큰 문제는 예산입니다.', '내용을 바로 씁니다'],
    ['이제는 결정할 시점입니다.', '누가 무엇을 해야 하는지'],
    ['추가 대책이 필요합니다.', '누가 무엇을 해야 하는지'],
    ['비용 절감의 일환으로 장비를 교체했습니다.', '~하려고'],
    ['이 제품은 최고의 장비로 꼽힙니다.', '누가 그렇게 평가했는지'],
    ['치열한 경쟁이 이어집니다.', '수치나 사실'],
    ['그리고 일정을 연기했습니다.', '`-고`나 `-며`로 잇습니다'],
    ['이 질문은 결국 하나로 수렴합니다.', '무엇을 결정하거나 해결해야 하는지'],
    ['강력한 성능을 제공합니다.', '수치나 사실'],
    ['신제품이 뜨거운 관심을 받았습니다.', '수치나 사실'],
    ['운송비의 영향은 무시할 수 없습니다.', '수치나 사실'],
    ['이번 계약은 의미가 적지 않습니다.', '무엇이 왜 중요한지'],
    ['관건은 납품 속도입니다.', '내용을 바로 씁니다'],
    ['문제는 담당자가 없다는 점입니다.', '무엇이 문제인지'],
    ['이 말은 비용이 증가한다는 뜻입니다.', '앞 문장과 합칩니다'],
    ['이 방법이 효과적임을 시사합니다.', '앞 문장과 합칩니다'],
    ['개인의 취미를 넘어 도시 설계로 확대되었습니다.', '무엇이 어떻게 달라지는지'],
    ['무인 매장의 등장은 고용의 변화를 보여 줍니다.', '알 수 있는 내용'],
    ['이번 실적이 전략의 효과를 증명합니다.', '무엇을 알 수 있는지'],
    ['두 업체의 경쟁은 끝나지 않습니다.', '지금 어떤 상태인지'],
    ['AI 대전은 아직 끝나지 않았습니다.', '지금 어떤 상태인지'],
    ['답은 반품 절차를 줄이는 것입니다.', '내용을 바로 씁니다'],
    ['첫 매장의 실패는 입지의 중요성을 보여 줍니다.', '알 수 있는 내용'],
    ['숫자가 이를 증명합니다.', '무엇을 알 수 있는지'],
    ['비용이 감소하였음을 뜻합니다.', '앞 문장과 합칩니다'],
    ['국내 시장을 넘어 해외로 확장합니다.', '무엇이 어떻게 달라지는지'],
    ['여기서는 설치 방법을 알아보겠습니다.', '본문을 바로 씁니다'],
    ['그 습관은 천천히 일상이 됐습니다.', '얼마나 걸렸는지'],
    ['가격은 더 이상 핵심이 아닙니다.', '무엇이 어떻게 달라졌는지'],
    ['재택근무는 선택이 아닌 필수가 되었습니다.', '왜 필요한지'],
    ['기대에 미치지 못한 결과라는 평가입니다.', '출처를 씁니다'],
    ['이 부서는 중요한 기능과 역할을 맡습니다.', '하나만 씁니다'],
  ]) {
    const hits = caught(text, 'cliche');
    assert.equal(hits.length, 1, text);
    assert.equal(hits[0].severity, 'warning', text);
    assert.ok(hits[0].detail.includes(advice), `${text}: ${hits[0].detail}`);
  }
});

test('글자가 같아도 사실을 전하는 문장은 상투적인 표현으로 보지 않는다', () => {
  for (const text of [
    '핵심 고객은 3곳입니다.',
    '이 함수는 목록을 둘로 나눕니다.',
    '제목을 크게 인쇄해 주십시오.',
    '점심시간은 1시까지입니다. 이제 회의를 시작합니다.',
    '단순한 query도 1초를 넘어 timeout이 발생했습니다.',
    '이 도로는 시장을 넘어 바닷가까지 이어집니다.',
    '이 요인은 결론적으로 비용과 관계없습니다.',
    '근거를 정리하면 다음과 같습니다.',
    '배송이 늦어진 이유입니다.',
    '이 버튼은 저장할 때 사용합니다.',
    '고객이 "매우 중요합니다"라고 적었습니다.',
    '고객 대응이 필요하면 연락해 주십시오.',
    '검토가 필요한 문서는 두 건입니다.',
    '환율 변동이 부담으로 작용했습니다.',
    '두 요인은 서로 작용하는 관계입니다.',
    'Server가 자동으로 작동합니다.',
    '동시에 시작한 두 작업이 충돌했습니다.',
    '올림픽은 세계에서 가장 큰 행사입니다.',
    '원인은 설정 파일에 있습니다.',
    '창고 열쇠는 사무실에 있습니다.',
    '강력한 비밀번호를 사용해 주십시오.',
    '강력한 태풍이 접근하고 있습니다.',
    '뜨거운 물을 사용합니다.',
    '이 오류는 무시할 수 없습니다.',
    '저장하지 않은 변경은 무시할 수 있습니다.',
    '문제는 표에 정리했습니다.',
    '답은 메일로 보냈습니다.',
    '배송 차량이 국경을 넘어 이동했습니다.',
    '분쟁이 국경을 넘어 확대되었습니다.',
    '제조국을 증명하는 서류입니다.',
    '여기서는 결제할 수 없습니다.',
    '나사를 천천히 조입니다.',
    '이 함수는 더 이상 사용하지 않습니다.',
    '이 항목은 선택이 아닙니다.',
    /* 상투적인 표현과 낱말이 같지만 사실을 전하는 문장입니다. */
    '대전은 공사가 끝나지 않았습니다.',
    '답은 3번입니다.',
    '결제 실패는 안내 창으로 보여 줍니다.',
    '데이터는 서명으로 증명합니다.',
    '서명은 데이터가 변조되지 않았음을 증명합니다.',
    '이 표시는 포함을 뜻합니다.',
    '빈칸은 다음을 의미합니다.',
    '검사에서 찾은 문제를 무시할 수 없습니다.',
    '매출이 100억을 넘어 계속 성장했습니다.',
    '이름 필드는 선택이 아닌 필수입니다.',
    '이메일은 선택이 아닌 필수 항목입니다.',
    '관리자 계정에는 강력한 권한이 있습니다.',
  ]) assert.deepEqual(caught(text, 'cliche'), [], text);
});

test('찾은 구절은 글에 쓴 어절 그대로 보여 주고 앞말과 뒷말 사이가 길면 가운데를 줄인다', () => {
  assert.match(caught('핵심은 재고입니다.', 'cliche')[0].detail, /"핵심은 재고입니다"/);
  assert.match(caught('상인의 버팀목을 마련했습니다.', 'figurative')[0].detail, /"상인의 버팀목을"/);
  assert.match(caught('이 제도가 상인의 버팀목이 되었습니다.', 'figurative')[0].detail, /"버팀목이 되었습니다"/);
  const long = '핵심은 매장마다 다르게 관리하던 재고 목록을 하나의 양식으로 통일하고 매주 갱신하는 것입니다.';
  assert.match(caught(long, 'cliche')[0].detail, /"핵심은 … 것입니다"/);
});

test('한 규칙의 여러 항목이 겹친 구절은 가장 긴 항목으로 한 번만 알리고 앞말과 뒷말 사이에 쓴 다른 표현은 따로 알린다', () => {
  assert.equal(caught('이는 사전 점검의 중요성을 시사합니다.', 'cliche').length, 1);
  const block = 'figurative-words: 파도=변화, 파도가 ~ 덮치다=크게 달라집니다., 기둥=기반';
  assert.deepEqual(found(block, '파도가 업계를 덮쳤습니다.'), ['파도가 업계를 덮쳤습니다']);
  assert.deepEqual(found(block, '파도가 회사의 기둥을 덮쳤습니다.'), ['파도가 회사의 기둥을 덮쳤습니다', '기둥을']);
  assert.deepEqual(found(block, '파도가 업계를 덮쳤습니다. 다른 파도를 기다립니다.'), ['파도가 업계를 덮쳤습니다', '파도를'], '겹치지 않은 자리는 따로 알립니다');
});

test('비유 표현의 안내가 문장이면 무엇을 써야 하는지 두 번 설명하지 않는다', () => {
  assert.match(caught('이 보험이 소상공인의 버팀목이 되었습니다.', 'figurative')[0].detail, /실제로 일어난 일이나 대상의 이름으로 씁니다\. 글자 그대로의 뜻/);
  assert.doesNotMatch(caught('업계의 지형을 바꿉니다.', 'figurative')[0].detail, /실제로 일어난 일이나 대상의 이름으로 씁니다/);
});

/* ---------------------------------------------------------------------------  반복 표현  --------------------------------------------------------------------------- */

test('문단, 목록 항목, 표의 행 하나에서 같은 표현을 정한 횟수보다 많이 쓰면 경고한다', () => {
  const hits = caught('검토가 늦어졌습니다. 결국 일정을 연기했습니다.\n결국 비용도 증가했습니다.', 'repeated-phrase');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].severity, 'warning');
  assert.equal(hits[0].line, 2, '마지막으로 쓴 줄을 알립니다');
  assert.match(hits[0].detail, /^문단, 목록 항목, 표의 행 하나에 "결국" 표현이 2번 나와 허용 횟수인 1번보다 많습니다\./);
  assert.equal(caught('- 결국 일정을 연기했습니다. 결국 비용도 증가했습니다.', 'repeated-phrase').length, 1);
  assert.equal(caught('| 일정 | 비용 |\n| --- | --- |\n| 결국 연기했습니다. | 결국 증가했습니다. |', 'repeated-phrase').length, 1);
  assert.equal(caught('품질을 위해 점검합니다. 안전을 위해 교육합니다. 고객을 위해 안내합니다.', 'repeated-phrase').length, 1);
});

test('반복 표현은 문단, 목록 항목, 표의 행마다 따로 집계하고 제목, 인용한 말, 코드에 쓴 표현은 횟수에서 제외한다', () => {
  for (const text of [
    '이를 통해 일정을 단축했습니다.',
    '이를 통해 일정을 단축했습니다.\n\n이를 통해 비용도 감소했습니다.',
    '- 이를 통해 일정을 단축했습니다.\n- 이를 통해 비용도 감소했습니다.',
    '| 부서 | 결과 |\n| --- | --- |\n| 영업 | 이를 통해 단축했습니다. |\n| 생산 | 이를 통해 감소했습니다. |',
    '## 결국 연기한 일정\n\n결국 비용도 증가했습니다.',
    '결국 일정을 연기했습니다. 고객은 "결국 연기했군요"라고 답했습니다.',
    '결국 일정을 연기했습니다. `결국`은 부사입니다.',
    '품질을 위해 점검합니다. 안전을 위해 교육합니다.',
    '두 회사의 대결국면이 길어졌습니다. 결국 일정을 연기했습니다.',
    '조건에 해당하는 고객을 찾습니다. 기준에 해당하면 연락하고 둘 다 해당하지 않으면 제외합니다.',
  ]) assert.deepEqual(caught(text, 'repeated-phrase'), [], text);
});

test('글 전체에서 쓸 수 있는 횟수를 넘은 표현도 알리고, 그 횟수는 글의 길이에 비례해 증가한다', () => {
  const [hit, ...rest] = caught('결국 일정을 연기했습니다.\n\n결국 비용도 증가했습니다.', 'repeated-phrase');
  assert.deepEqual(rest, []);
  assert.equal(hit.line, 3, '마지막으로 쓴 줄을 알립니다');
  assert.match(hit.detail, /^글 전체에 "결국" 표현이 2번 나와 이 길이의 글에 허용한 1번보다 많습니다\./);
  const filler = Array.from({ length: 100 }, (_, i) => `${i + 1}번 창고의 재고 수량을 확인하고 담당자에게 전달했습니다.`).join('\n\n');
  assert.deepEqual(caught(`결국 일정을 연기했습니다.\n\n${filler}\n\n결국 비용도 증가했습니다.`, 'repeated-phrase'), [], '한글 2,000자가 넘는 글에는 두 번까지 쓸 수 있습니다');
  /* 같은 표현을 문단에서 이미 알렸으면 글 전체에서는 다시 알리지 않습니다. */
  assert.equal(caught('결국 일정을 연기했습니다. 결국 비용도 증가했습니다.\n\n결국 인력도 부족합니다.', 'repeated-phrase').length, 1);
  assert.deepEqual(caught('결국 일정을 연기했습니다.\n\n결국 비용도 증가했습니다.', 'repeated-phrase', parseRuleBlock('max-repeats-per-1k: 결국=0')), [], '0을 적으면 검사하지 않습니다');
});

test('추측하는 종결 표현, 같은 틀로 대비한 표현, 뜻이 넓은 명사를 반복한 글을 알리고 한두 번 쓴 글은 알리지 않는다', () => {
  for (const text of [
    '부품이 충분한 듯합니다. 일정이 적절하다고 여겨집니다. 비용은 증가할 것으로 보입니다.',
    '원인은 설정인 것 같습니다. 일정도 늦어질 것 같습니다. 비용도 증가할 것 같습니다.',
    '이 문제는 기술이라기보다 문화입니다. 비용이라기보다 투자입니다. 규칙이라기보다 습관입니다.',
    '고객에게는 편리함입니다. 직원에게는 비용입니다. 대표에게는 기회입니다. 업체에게는 부담입니다.',
    '비용 구조를 설계합니다. 조직 구조를 변경합니다. 수익 구조를 검토합니다. 거래 구조를 정합니다.',
    '목록이 만들어졌습니다. 표가 만들어집니다. 보고서도 만들어집니다.',
    '비용이 낮다는 점과 관리가 쉽다는 점, 고장이 적다는 점이 다릅니다. 납품이 빠르다는 점도 다릅니다.',
  ]) assert.equal(caught(text, 'repeated-phrase').length, 1, text);
  /* 그래프의 점, 점수, 점검처럼 다른 뜻으로 쓴 `점`은 횟수에서 제외합니다. */
  for (const text of ['빨간 점은 매출입니다. 파란 점은 비용입니다. 검은 점은 이익입니다. 작은 점은 예측값입니다.', '측정한 점수는 80점입니다. 다시 측정한 점수는 85점입니다. 개선한 점수는 90점입니다. 보정한 점수는 92점입니다.'])
    assert.deepEqual(caught(text, 'repeated-phrase'), [], text);
  for (const text of ['부품이 충분한 듯합니다. 비용은 증가할 것으로 보입니다.', '원인은 설정인 것 같습니다. 일정도 늦어질 것 같습니다.', '고객에게는 메일로, 직원에게는 메신저로 알립니다.', '조직 구조를 변경했습니다. 구조 변경 결과는 표에 있습니다.', '측정 기준과 합격 기준을 정했습니다. 기준은 표에 있습니다.', '점심에 점포를 점검하고 점수를 적었습니다. 점차 개선되는 점이 보입니다.'])
    assert.deepEqual(caught(text, 'repeated-phrase'), [], text);
});

test('반복 표현은 표에 적은 글자가 아니라 글에 쓴 어절을 보여 주고 `term-exempt`에 적은 구절은 횟수에서 제외한다', () => {
  assert.match(caught('이 개선이 성과로 이어지고 매출 증가로 이어집니다.', 'repeated-phrase')[0].detail, /"성과로 이어지고", "증가로 이어집니다" 표현이 합쳐서 2번 나와 허용 횟수인 1번보다/);
  assert.deepEqual(caught('두 구간은 서로 이어지고 다음 구간도 바로 이어집니다. 순서대로 이어지는 구간입니다.', 'repeated-phrase'), []);
  const block = 'max-repeats-per-unit: 결국=1\nterm-exempt: 결국 노선';
  assert.equal(caught('결국 노선을 변경했습니다. 결국 연기했습니다.', 'repeated-phrase', parseRuleBlock(block)).length, 0);
  assert.equal(caught('결국 변경했습니다. 결국 연기했습니다.', 'repeated-phrase', parseRuleBlock(block)).length, 1);
});

test('`max-repeats-per-unit`의 항목 하나에 여러 표현을 적으면 횟수를 합산하고 0을 적으면 검사하지 않는다', () => {
  const text = '또한 비용이 감소했습니다. 아울러 일정도 단축되었습니다. 또한 오류도 감소했습니다.';
  assert.match(caught(text, 'repeated-phrase')[0].detail, /"또한", "아울러" 표현이 합쳐서 3번 나와 허용 횟수인 2번보다/);
  assert.equal(caught(text, 'repeated-phrase', parseRuleBlock('max-repeats-per-unit: 또한|아울러=3')).length, 0);
  assert.equal(caught(text, 'repeated-phrase', parseRuleBlock('max-repeats-per-unit: 또한|아울러=0')).length, 0);
  assert.equal(caught(text, 'repeated-phrase', parseRuleBlock('max-repeats-per-unit: 또한=1, 아울러=1')).length, 1);
});

/* ---------------------------------------------------------------------------  적용 범위  --------------------------------------------------------------------------- */

test('비유 표현, 상투적인 표현, 반복 표현을 경고로 보고하고 파일을 편집할 때 Claude에게 알린다', () => {
  for (const rule of PHRASE_RULES) {
    assert.ok(RULES.advisoryRules.includes(rule), rule);
    assert.ok(RULES.reviewRules.includes(rule), rule);
  }
});

test('답변을 표시하기 전에 비유 표현과 상투적인 표현은 수정하게 하고 반복 표현은 수정하게 하지 않는다', () => {
  assert.deepEqual(PHRASE_RULES.filter((rule) => RULES.answerRewriteRules.includes(rule)), ['figurative', 'cliche']);
});

test('일반 독자가 읽는 글에서도 비유 표현, 상투적인 표현, 반복 표현을 찾고, 이 규칙의 키가 없는 이전 규칙 문서를 쓰면 찾지 않는다', () => {
  const text = '이 제도가 상인의 버팀목이 되었습니다. 결국 핵심은 비용입니다. 결국 일정도 문제입니다.';
  for (const rule of PHRASE_RULES) {
    assert.equal(caught(text, rule, RULES, 'doc', { generalReader: true }).length, 1, rule);
    assert.deepEqual(caught(text, rule, parseRuleBlock('formal-words: 날수=일수')), [], rule);
  }
});

/* ---------------------------------------------------------------------------  낱말 표의 표기  --------------------------------------------------------------------------- */

test('`앞말 ~ 뒷말` 항목은 같은 문장에서 앞말 뒤에 뒷말이 나올 때만 찾는다', () => {
  const block = 'figurative-words: 바람이|물결이 ~ 거세다|몰아치다=크게 달라집니다.';
  assert.deepEqual(found(block, '변화의 물결이 업계 전반에 거셉니다.'), ['물결이 업계 전반에 거셉니다']);
  assert.deepEqual(found(block, '바람이 다시 몰아쳤습니다.'), ['바람이 다시 몰아쳤습니다']);
  for (const text of ['바람이 붑니다. 비가 거셉니다.', '비가 거세고 바람이 붑니다.', '| 바람이 붑니다 | 비가 거셉니다 |', '바람이 붑니다\n비가 거셉니다']) assert.deepEqual(found(block, text), [], text);
  assert.deepEqual(found(block, `바람이 ${'아주 '.repeat(30)}거셉니다.`), [], '앞말에서 80자 넘게 떨어진 말은 찾지 않습니다');
  assert.deepEqual(found(block, '바람이 v1.2보다 거셉니다.'), ['바람이 v1.2보다 거셉니다'], '숫자 사이의 점은 문장 끝이 아닙니다');
});

test('기본형으로 적은 동사와 형용사는 활용형까지 찾고 `-`를 붙인 말은 그 글자로 시작하는 말만 찾는다', () => {
  for (const [text, want] of [
    ['비용을 어루만집니다.', '어루만집니다'], ['비용을 어루만졌습니다.', '어루만졌습니다'], ['비용을 어루만진 결과입니다.', '어루만진'], ['비용을 어루만지면 됩니다.', '어루만지면'], ['비용을 어루만져 봅니다.', '어루만져'],
  ]) assert.deepEqual(found('figurative-words: 어루만지다=조정하다', text), [want]);
  for (const [text, want] of [['초안이 거칩니다.', '거칩니다'], ['거친 초안입니다.', '거친'], ['초안이 거칠었습니다.', '거칠었습니다']]) assert.deepEqual(found('figurative-words: 거칠다=정리되지 않다', text), [want]);
  assert.deepEqual(found('figurative-words: 어루만지-=조정하다', '비용을 어루만집니다. 비용을 어루만지면 됩니다.'), ['어루만지면']);
  /* `formal-words`처럼 활용형을 찾지 않는 표에서는 `다`로 끝나는 말을 적은 글자 그대로 찾습니다. */
  assert.deepEqual(found('formal-words: 어루만지다=조정하다', '비용을 어루만집니다.', 'formal-word'), []);
});

test('앞에 다른 말을 붙인 동사는 어간이 한 글자여도 활용형을 찾고 앞말이 다르면 찾지 않는다', () => {
  const block = 'figurative-words: 날을 갈다=준비하다, 줄을 서다=기다리다';
  for (const [text, want] of [
    ['경쟁사가 날을 갈고 있습니다.', '날을 갈고'], ['경쟁사가 날을 갑니다.', '날을 갑니다'], ['경쟁사가 날을 갈았습니다.', '날을 갈았습니다'], ['투자자가 줄을 섭니다.', '줄을 섭니다'], ['투자자가 줄을 섰습니다.', '줄을 섰습니다'], ['투자자가 줄을 선 이유입니다.', '줄을 선'],
  ]) assert.deepEqual(found(block, text), [want], text);
  for (const text of ['원두를 갈았습니다.', '앞에 섰습니다.', '줄을 선택했습니다.', '날을 갈색으로 칠했습니다.']) assert.deepEqual(found(block, text), [], text);
});

test('활용할 때 어간의 끝 두 글자가 달라지는 동사도 기본형으로 적으면 활용형까지 찾는다', () => {
  for (const [block, rule] of [
    ['figurative-words: 서두르다=앞당기다', 'figurative'], ['literal-verbs: 서두르다=앞당기다', 'literal-verb'], ['object-verbs: 일정|deploy>서두르다=앞당기다', 'literal-verb'], ['native-verbs: 서두르다=앞당기다', 'native-verb'],
  ]) {
    for (const text of ['일정을 서둘러 주십시오.', '일정을 서둘렀습니다.', '일정을 서두른 결과입니다.', '일정을 서두릅니다.', 'Deploy를 서둘러 주십시오.']) assert.equal(caught(text, rule, parseRuleBlock(block)).length, 1, `${block} | ${text}`);
  }
});

test('`-말-`은 앞말에 붙어 있으면 뒤에 어떤 말이 이어져도 찾고 `^말`은 문장 첫머리에 있으면 쉼표가 붙어도 찾는다', () => {
  assert.deepEqual(found('figurative-words: -의 파수꾼-=담당자', '안전의 파수꾼입니다.'), ['안전의 파수꾼입니다']);
  assert.deepEqual(found('figurative-words: -의 파수꾼-=담당자', 'API의 파수꾼이라고 합니다.'), ['API의 파수꾼이라고']);
  assert.deepEqual(found('figurative-words: -의 파수꾼-=담당자', '파수꾼이 근무합니다.'), []);
  assert.deepEqual(found('cliches: ^바야흐로=이제', '바야흐로, 봄입니다.', 'cliche'), ['바야흐로']);
  assert.deepEqual(found('cliches: ^바야흐로=이제', '때는 바야흐로 봄입니다.', 'cliche'), []);
});

test('영어 소문자로 시작하는 항목은 첫 글자를 대문자로 쓴 낱말도 찾고 다른 영어 낱말의 일부는 찾지 않는다', () => {
  const block = 'figurative-words: agent의 두뇌=model';
  assert.deepEqual(found(block, 'Agent의 두뇌를 교체했습니다.'), ['Agent의 두뇌를']);
  assert.deepEqual(found(block, '새 agent의 두뇌입니다.'), ['agent의 두뇌입니다']);
  for (const text of ['Subagent의 두뇌입니다.', 'user_agent의 두뇌입니다.', '`agent의 두뇌`는 비유 표현입니다.']) assert.deepEqual(found(block, text), [], text);
});

test('`term-exempt`의 구절 안에서 시작한 활용형은 뒤에 어떤 어미가 이어져도 통과하고 구절 밖에서 다시 쓰면 찾는다', () => {
  const block = 'figurative-words: 어루만지다=조정하다, 파도=변화, 바람이 ~ 거세다=크게 달라집니다.\nterm-exempt: 상처를 어루만, 파도 높이, 바닷바람이, 바람이 서쪽에서';
  for (const text of ['상처를 어루만졌습니다.', '상처를 어루만지는 손길입니다.', '파도 높이를 측정했습니다.', '바람이 서쪽에서 거셉니다.']) assert.deepEqual(found(block, text), [], text);
  assert.deepEqual(found(block, '상처를 어루만진 뒤 비용을 어루만졌습니다.'), ['어루만졌습니다']);
  assert.deepEqual(found(block, '파도가 업계를 덮쳤습니다.'), ['파도가']);
});

test('규칙 표에서 대신 쓰라고 안내하는 표현은 다른 규칙의 위반이 아니다', () => {
  /* 안내한 대로 수정한 글에서 다시 경고가 나오면 어느 표현을 써야 하는지 알 수 없습니다. */
  const names = ['translationese', 'literal-verb', 'native-verb', 'double-passive', 'hanja-word', 'colloquial', 'formal-word', 'business-term', 'figurative', 'cliche'];
  const tables = ['translationesePatterns', 'literalVerbs', 'objectVerbs', 'nativeVerbs', 'hanjaWords', 'colloquialWords', 'formalWords', 'businessTerms', 'figurativeWords', 'cliches', 'workExpressions', 'workExpressionContexts'];
  const advised = tables.flatMap((table) => [...RULES[table].values()].filter((right) => !right.endsWith('.')).flatMap((right) => right.split(' 또는 ')).map((word) => word.replace(/^~|\(형용사\)$/gu, '').trim()));
  assert.ok(advised.length > 300, `${advised.length}`);
  for (const word of new Set(advised)) assert.deepEqual(checkText(word, RULES, 'doc').filter((v) => names.includes(v.rule)).map((v) => v.detail), [], word);
});

/* ---------------------------------------------------------------------------  정규 표현식 생성  --------------------------------------------------------------------------- */

test('규칙에 적은 표현이 글에 없으면 그 표현의 정규 표현식을 만들지 않는다', () => {
  /* Hook은 실행할 때마다 규칙 문서를 새로 읽습니다. 정규 표현식을 모두 만들어 글에서 찾으면 검사 한 번에 1초가 넘게 걸리기도 합니다. */
  const Original = globalThis.RegExp;
  const made = (block, text) => {
    const rules = parseRuleBlock(block);
    let count = 0;
    globalThis.RegExp = class extends Original {
      constructor(...args) {
        super(...args);
        count += 1;
      }
    };
    try {
      checkText(text, rules, 'doc');
    } finally {
      globalThis.RegExp = Original;
    }
    return count;
  };
  const base = 'formal-words: 날수=일수';
  const unused = '설정을 변경하였습니다.';
  const used = '비용을 어루만지는 제도의 파수꾼이 날을 갈고 바람이 거셉니다.';
  for (const line of [
    'figurative-words: 어루만지다=조정하다, 날을 갈다=준비하다, -의 파수꾼-=담당자, 바람이 ~ 거세다=크게 달라집니다.',
    'cliches: 어루만지다=조정하다, -의 파수꾼=담당자, 바람이 ~ 거세다=크게 달라집니다.',
    'max-repeats-per-unit: 어루만지다|-의 파수꾼=1',
    'literal-verbs: 어루만지다=조정하다, @latin:어루만지다=조정하다',
    'object-verbs: 비용|agent>어루만지다=조정하다',
    'native-verbs: 어루만지다=조정하다',
  ]) {
    assert.equal(made(`${base}\n${line}`, unused), made(base, unused), line);
    assert.ok(made(`${base}\n${line}`, used) > made(base, used), line);
  }
});
