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

/* 부사가 `향후 발생하는 오류`처럼 뒤의 명사를 꾸미는 말에 걸리는지 봅니다. `words`에는 부사 뒤의 어절을, `end`에는 문장이나 절을 끝맺는 어절의 번호를 넘깁니다. */
const modifiesNoun = (words, end = words.length) =>
  words.slice(0, Math.min(end, WORDS_TO_CHECK)).some((word, i) => isModifier(word) && !DEGREE.test(word) && !FUTURE_NOUN.test(words[i + 1] ?? ''));

/* `고려해 주시면 좋겠습니다`, `알겠습니다`처럼 요청하거나 답하는 말입니다. 앞으로 할 일을 알리는 문장이 아니므로 찾지 않습니다. */
const NOT_PLAN = /(?:좋|감사하|고맙|알|모르)겠/u;

/* 지금과 비교한 문장인지 `closing-adverb-exempt`에 적은 말로 판단합니다. */
const comparesWithNow = (sentence, rules) => (rules.closingAdverbExempt ?? []).some((word) => new RegExp(`(?<![가-힣])${escapeRe(word)}`, 'u').test(sentence));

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
  const compares = (sentence) => comparesWithNow(sentence, rules);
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
      if (modifiesNoun(words, end)) continue;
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

/* `품질입니다`, `경쟁력이 됩니다`, `커집니다`처럼 앞으로 어떻게 될지 말하며 끝낸 문장입니다. `접수합니다`, `안내합니다`처럼 절차를 알리는 문장과 `보내 주십시오` 같은 요청은 전망이 아니므로 찾지 않습니다. */
const OUTLOOK = new RegExp(
  `(?:${[
    '입니다|이다|이에요|예요',
    '[이가] (?:됩니다|된다|돼요)',
    '집니다|진다|져요',
    '(?:에|데) (?:달려 )?(?:있습니다|있다|있어요)',
    '(?:중요|불가피|치열)(?:합니다|하다|해요)',
    '(?:성장|증가|감소|확대|확산|심화|가속화|발전|진화|변화)(?:합니다|됩니다|한다|된다|해요|돼요)',
    '큽니다|크다|커요|[높많밝](?:습니다|다|아요)',
  ].join('|')})[.!)"'”’*_\\s]*$`,
  'u',
);

/* `매주`, `내년`, `3월`처럼 언제인지 밝힌 말입니다. */
const TIME = /(?<![가-힣])(?:매일|매주|매월|매달|매년|매번|내일|내달|내년|올해|연말|연내|상반기|하반기|다음\s?(?:주|달|해|분기)|이번\s?(?:주|달|분기)|\d+(?:년|월|일|시|분기))/u;

/* `요청이 늘면`, `도입할 경우`처럼 조건을 밝힌 말입니다. `화면`, `측면`처럼 끝 글자만 같은 명사는 제외합니다. */
const CONDITION = /(?:(?<![화측도서표장])면|경우|때)(?:에|에는|에만)?,?(?=\s)/u;

/*
 * 글의 뒷부분에서 `closing-adverbs`에 적은 부사로 시작한 문장을 찾습니다. `향후 경쟁의 핵심은 품질입니다`처럼 시점이나 조건 없이 전망을 말하며 글을 끝내는 문장이 여기에 듭니다.
 * `closing-adverb-tail-ratio`가 0.3이면 마지막 30%의 문장만 봅니다. 문장이 `min-composition-sentences`에 적은 수보다 적은 글은 보지 않습니다.
 * 시점이나 조건을 밝힌 문장, 지금과 비교한 문장, 부사가 `향후 발생하는 비용`처럼 뒤의 명사를 꾸미는 문장, `향후 일정`처럼 `term-exempt`에 적은 구절로 시작한 문장은 제외합니다. `future-endings`에 적은 말로 끝난 문장은 `findClosingAdverbs`가 확인하므로 여기서는 보지 않습니다.
 * `sentences`에는 산문 문장과 줄 번호를 글에 나온 순서대로 넘깁니다. 이 부사는 삭제하면 뜻이 달라질 수 있으므로 자동으로 삭제하지 않고 알리기만 합니다.
 */
export function tailAdverbViolations(sentences, rules) {
  const ratio = rules.closingAdverbTailRatio ?? 0;
  const min = rules.minCompositionSentences ?? 0;
  const adverbs = [...(rules.closingAdverbs ?? new Map()).keys()].flatMap(partsOf);
  if (ratio <= 0 || min <= 0 || adverbs.length === 0 || sentences.length < min) return [];
  const opener = new RegExp(`^[*_]*(${adverbs.map(escapeRe).sort((a, b) => b.length - a.length).join('|')})(?:은|는)?[ \\t,]+`, 'u');
  const from = Math.floor(sentences.length * (1 - ratio));
  return sentences.flatMap(({ text: sentence, line }, i) => {
    const m = i < from ? null : opener.exec(sentence);
    if (m === null || !OUTLOOK.test(sentence)) return [];
    const rest = sentence.slice(m[0].length).trim();
    const words = rest.split(/\s+/u);
    if ((rules.futureEndings ?? []).some((ending) => words.at(-1).includes(ending))) return [];
    if (PERIOD.test(rest) || TIME.test(rest) || CONDITION.test(sentence) || modifiesNoun(words)) return [];
    if (comparesWithNow(sentence, rules) || comparesWithNow(sentences[i - 1]?.text ?? '', rules)) return [];
    if ((rules.termExempt ?? []).some((phrase) => sentence.replace(/^[*_]+/u, '').startsWith(phrase))) return [];
    return [{
      rule: 'closing-adverb',
      detail: `글의 뒷부분에서 ${JSON.stringify(m[1])}만 쓰고 시점이나 조건 없이 전망을 말했습니다. 시점이나 조건을 알면 함께 쓰고, 이 말이 없어도 뜻이 같으면 삭제합니다.`,
      line,
    }];
  });
}
