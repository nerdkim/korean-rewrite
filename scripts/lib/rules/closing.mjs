/* 앞으로 할 일을 알리는 문장에 시점을 밝히지 않고 쓴 부사를 찾습니다. `향후`, `앞으로`, `중장기적으로`가 여기에 듭니다. */
import { isModifier } from '../conjugate.mjs';
import { escapeRe, lineOf, sentencesOf, stripQuoted } from '../text.mjs';

const partsOf = (key) => key.split('|').map((part) => part.trim()).filter((part) => part.length > 0);

/* `향후 3개월 동안`, `앞으로 몇 년`처럼 부사 뒤에 이어 쓴 기간이나 시점입니다. 시점을 밝혔으므로 찾지 않습니다. `향후 5개 지점`처럼 기간이 아닌 수량은 여기에 들지 않습니다. */
const PERIOD = /^(?:(?:약|최소|최대|적어도)\s*)?(?:(?:\d[\d~.,\s-]*|몇\s?|수(?:십\s?)?|[일이삼사오육칠팔구십]\s?)(?:개년|년|개월|월|달|주|일|시간|분기)|(?:한|두|세|네|한두|두세|서너)\s?(?:달|해|주|분기)|며칠|일주일|보름|반년|하루|이틀|사흘)/u;

/* `고객 앞으로`, `문 앞으로`처럼 조사 없는 명사 바로 뒤에 쓴 말은 받는 사람이나 방향을 나타냅니다. 부사로 쓴 말은 문장 첫머리나 조사, 연결 어미 뒤에 옵니다. */
const AFTER_PARTICLE = /(?:^|[^가-힣A-Za-z0-9]|은|는|이|가|도|에|에서|에게|로|을|를|의|와|과|께|며|고|면|지만|므로|서|니|부터|까지|보다|만)$/u;

/* `추가할 예정`, `추가할 수`처럼 꾸미는 말 뒤에 와서 서술어나 부사어를 이루는 말입니다. 이 말 앞에 온 `추가할`은 `향후 발생하는 오류`의 `발생하는`과 달리 명사를 꾸미는 말로 보지 않습니다. */
const FUTURE_NOUN = /^(?:예정|계획|것|수|방침|전망|때|정도|만큼)/u;

/* `더 많은 지점`의 `많은`처럼 정도를 나타내는 말은 부사와 관계없이 뒤의 명사만 꾸밉니다. */
const DEGREE = /(?:많|적|높|낮)은$/u;

/* 부사 뒤에서 명사를 꾸미는 말을 찾을 어절 수입니다. */
const WORDS_TO_CHECK = 3;

/* `고려해 주시면 좋겠습니다`, `알겠습니다`처럼 요청하거나 답하는 말입니다. 앞으로 할 일을 알리는 문장이 아니므로 찾지 않습니다. */
const NOT_PLAN = /(?:좋|감사하|고맙|알|모르)겠/u;

/* 이 어절이 앞으로 할 일을 알리며 문장이나 절을 끝맺는지 봅니다. */
const closes = (word, last, endings) => !NOT_PLAN.test(word) && endings.some((ending) => word.includes(ending)) && (last || /(?:이며|이고|이지만|이므로|이나|이라|인데),?$/u.test(word));

/*
 * `closing-adverbs`에 적은 부사를 찾습니다. `future-endings`에 적은 말로 끝난 문장이나 절에서만 찾습니다.
 * 같은 문장이나 바로 앞 문장에 `closing-adverb-exempt`에 적은 `현재`, `지금` 같은 말이 있으면 지금과 비교한 문장이므로 찾지 않습니다.
 * `향후 발생하는 오류`처럼 뒤에 오는 명사를 꾸미는 말의 일부로 쓴 부사도 삭제하면 뜻이 달라지므로 찾지 않습니다.
 * 찾은 자리마다 부사(`word`), 대신 쓸 말(`right`), 위치(`index`)를 돌려줍니다.
 */
export function findClosingAdverbs(text, rules) {
  const table = [...(rules.closingAdverbs ?? new Map())].flatMap(([key, right]) => partsOf(key).map((word) => ({ word, right })));
  const endings = rules.futureEndings ?? [];
  if (table.length === 0 || endings.length === 0 || !table.some(({ word }) => text.includes(word))) return [];
  const plain = stripQuoted(text);
  const pattern = new RegExp(`(?<![가-힣])(?:${table.map(({ word }) => escapeRe(word)).sort((a, b) => b.length - a.length).join('|')})(?=[ \\t,])`, 'gu');
  const exempt = (rules.termExempt ?? []).filter((phrase) => table.some(({ word }) => phrase.includes(word)));
  const compares = (sentence) => (rules.closingAdverbExempt ?? []).some((word) => new RegExp(`(?<![가-힣])${escapeRe(word)}`, 'u').test(sentence));
  const hits = [];
  let previous = '';
  for (const { text: sentence, index } of sentencesOf(plain)) {
    const before = previous;
    previous = sentence;
    if (compares(sentence) || compares(before)) continue;
    for (const m of sentence.matchAll(pattern)) {
      const at = index + m.index;
      const words = sentence.slice(m.index + m[0].length).replace(/^,/u, '').trim().split(/\s+/u);
      const end = words.findIndex((word, i) => closes(word, i === words.length - 1, endings));
      if (end === -1 || PERIOD.test(words.join(' ')) || !AFTER_PARTICLE.test(sentence.slice(0, m.index).trimEnd())) continue;
      if (exempt.some((phrase) => plain.startsWith(phrase, at - phrase.indexOf(m[0])))) continue;
      if (words.slice(0, Math.min(end, WORDS_TO_CHECK)).some((word, i) => isModifier(word) && !DEGREE.test(word) && !FUTURE_NOUN.test(words[i + 1]))) continue;
      hits.push({ word: m[0], right: table.find(({ word }) => word === m[0]).right, index: at });
    }
  }
  return hits;
}

export function closingAdverbViolations(text, rules) {
  return findClosingAdverbs(text, rules).map(({ word, right, index }) => ({
    rule: 'closing-adverb',
    detail: `앞으로 할 일을 알리는 문장에 ${JSON.stringify(word)}만 쓰고 시점을 밝히지 않았습니다. ${right.length > 0 ? right : '시점을 알면 시점을 쓰고 모르면 이 부사를 삭제합니다.'}`,
    line: lineOf(text, index),
  }));
}
