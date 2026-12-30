/* 낱말 표에 적은 말을 글에서 찾는 도구입니다. `vocabulary.mjs`의 낱말 규칙, `density.mjs`의 반복 표현 규칙, `replace.mjs`의 음차 치환에서 사용합니다. */
import { verbHead, verbSource } from '../conjugate.mjs';
import { escapeRe, lazy, lineOf, sentencesOf, stripQuoted } from '../text.mjs';

/* 낱말 바로 뒤에 붙는 접미사입니다. `test용`, `server별`, `token화`처럼 씁니다. */
const SUFFIX = '(?:들|용|별|상|간|내|중|시|화)';

/* 조사입니다. `에서는`, `으로도`처럼 셋까지 이어 붙여도 낱말 끝으로 봅니다. */
const PARTICLE =
  '(?:에게서|한테서|으로부터|로부터|으로서|로서|으로써|로써|이든지|든지|이라도|라도|이나마|나마|이야말로|야말로|이라는|라는|이라고|라고|에게|에서|에다가|에다|한테|께서|까지|부터|보다|처럼|마다|조차|마저|이나|이든|이랑|하고|밖에|대로|같이|끼리|만큼|이며|이고|이란|이요|이|가|을|를|은|는|의|에|께|으로|로|와|과|랑|도|만|나|든|뿐|며|고|란|요)';

/* 서술격 조사 `이다`가 붙은 꼴입니다. */
const COPULA =
  '(?:이?(?:다|고|며|면|라|란|라서|라도|라면|라는|라고|라며|지만|지|야|죠|자|니|니까|므로|나|거나|든|든지|어서|어야|어도|에요|여서|여야|여도)|예요|입니다|입니까|인|인데|인데도|인지|인가|인가요|일|일까|일지|일수록|임|(?:이었|였)[가-힣]{0,3})';

/* `-하다`, `-되다`, `-시키다`가 붙은 꼴입니다. `모델하우스`처럼 `하` 뒤에 어미가 아닌 글자가 오면 다른 낱말로 봅니다. */
const VERB = '(?:(?:하|되)[고는니다며면여였어었자지게기도겠던려시세셔셨십실신므더나든라느거되]|[한할함합해했됨된될됩돼됐]|시[키킨킬켜켰킵킴])[가-힣]*';

/* 낱말 뒤에 이어진 한글이 접미사, 조사, 어미뿐인지 봅니다. `머지않아`, `캐시백`, `빌드업`, `리포트`처럼 다른 낱말이 이어지면 잡지 않습니다. */
const WORD_REST = `${SUFFIX}{0,2}(?:${PARTICLE}{1,3}|${COPULA}|${VERB})?`;
const REST = new RegExp(`^${WORD_REST}$`, 'u');

/* 한글이나 숫자가 바로 앞에 붙은 자리는 다른 낱말의 일부로 봅니다. `1분기`, `블로그`, `나머지`가 그런 예입니다. 영어로 시작하는 항목은 앞에 영어 글자나 `_`가 붙은 자리도 뺍니다. */
const WORD_START = /(?<![가-힣0-9])[가-힣]|(?<![가-힣0-9A-Za-z_])[A-Za-z]/gu;

/*
 * 항목 앞뒤에 붙이는 표시입니다.
 * `_`를 앞에 붙인 항목은 조사나 어미 없이 홀로 쓴 낱말만 잡습니다. `^`를 앞에 붙인 항목은 문장 첫머리에 홀로 쓴 낱말만 잡으며, 낱말 바로 뒤에 쉼표를 찍어도 잡습니다.
 * `-`를 앞에 붙인 항목은 앞말에 붙여 쓴 말만 잡습니다. `물어내-`처럼 `-`를 뒤에 붙인 항목은 뒤에 어떤 말이 이어져도 잡습니다. `-다는 점은 분명하-`처럼 앞뒤에 모두 붙일 수도 있습니다.
 */
const PREFIX_KINDS = { _: 'alone', '^': 'start', '-': 'ending' };

/* 영어 소문자로 시작하는 말에는 첫 글자를 대문자로 쓴 말도 추가합니다. 문장 첫머리에서는 `Log가`처럼 쓰기 때문입니다. */
function withCapital(part) {
  const capital = part.replace(/^([_^-]?)([a-z])/u, (_, mark, letter) => mark + letter.toUpperCase());
  return capital === part ? [part] : [part, capital];
}

/* 표의 왼쪽 값을 `|`로 나눠 찾을 꼴을 만듭니다. `verbs`가 true이면 `다`로 끝나는 말을 동사의 기본형으로 보고 활용형까지 찾습니다. */
function formsOf(key, verbs = false) {
  return key
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .flatMap(withCapital)
    .map((part) => {
      const prefix = PREFIX_KINDS[part[0]];
      const body = (prefix === undefined ? part : part.slice(1)).trim();
      if (prefix === 'alone') return { text: body, kind: 'alone' };
      const open = body.endsWith('-');
      const text = open ? body.slice(0, -1).trim() : body;
      if (prefix === 'ending') return { text, kind: open ? 'open-ending' : 'ending' };
      if (prefix === 'start') return { text, kind: open ? 'start-stem' : 'start' };
      if (open) return { text, kind: 'stem' };
      const head = verbs ? verbHead(text) : null;
      return head === null ? { text, kind: 'word' } : { text, kind: 'verb', head, verb: lazy(() => verbSource(text)) };
    })
    .filter((form) => form.text.length > 0);
}

/* 찾을 꼴에 늘 들어 있는 글자입니다. 글에 이 글자가 없으면 그 꼴도 없으므로 정규 표현식을 만들지 않습니다. */
const headOf = ({ text, head = text }) => head;

/* 앞말과 뒷말을 나누는 표시입니다. `핵심은 ~ -입니다`는 한 문장에서 `핵심은` 뒤에 `입니다`가 나오는 자리를 찾습니다. 앞말과 뒷말은 각각 `|`로 여럿 적을 수 있습니다. */
const PAIR = ' ~ ';

/* 앞말 뒤에서 뒷말을 찾을 범위입니다. 뒷말까지 합쳐 80자를 보며 문장이 끝나는 부호, 줄바꿈, 표 칸을 나누는 기호는 넘지 않습니다. `0.5`나 `package.json`의 점은 문장이 끝나는 부호로 보지 않습니다. */
const PAIR_WINDOW = /(?:[^.!?|\n]|[.!?](?=[^\s"'”’)\]*_])){0,80}/uy;

/* 찾을 꼴 하나를 정규 표현식 pattern으로 만듭니다. */
function sourceOf({ text, kind, verb }) {
  const literal = escapeRe(text);
  if (kind === 'ending') return `${literal}(?![가-힣])`;
  if (kind === 'open-ending') return literal;
  const start = /^[A-Za-z]/u.test(text) ? '(?<![가-힣0-9A-Za-z_])' : '(?<![가-힣0-9])';
  if (kind === 'verb') return `${start}${verb()}`;
  if (kind === 'alone') return `${start}${literal}(?=[ \\t])`;
  if (kind === 'start') return `${start}${literal}(?=[ \\t,])`;
  if (kind === 'stem' || kind === 'start-stem') return `${start}${literal}`;
  return `${start}${literal}(?=${WORD_REST}(?![가-힣]))`;
}

/* 줄 앞의 목록 표시, checkbox, 제목 표시, 인용 표시입니다. */
const LINE_MARKER = '(?:(?:[-*+]|\\d+[.)])[ \\t]+(?:\\[[ xX]\\][ \\t]+)?|#{1,6}[ \\t]+|>[ \\t]*)';

/* 낱말 바로 앞에 붙는 굵은 글씨, 기울임, link를 여는 표시입니다. */
const OPENER = '(?:\\*\\*|__|\\*|_|\\[)*';

/* 문장을 끝내는 부호와 그 뒤에 붙는 닫는 따옴표, 괄호, 굵은 글씨 표시입니다. */
const SENTENCE_END = '[.!?]["\'”’)\\]*_]*';

/* 문장 끝 부호 뒤의 자리입니다. */
const AFTER_SENTENCE_END = new RegExp(`${SENTENCE_END}[ \\t]+${OPENER}$`, 'u');

/* 표 칸의 첫머리입니다. */
const CELL_START = new RegExp(`\\|[ \\t]*${OPENER}$`, 'u');

/* `- **이름:** `, `**이름**: `처럼 굵은 글씨로 쓴 항목 이름 바로 뒤입니다. */
const AFTER_BOLD_LABEL = new RegExp(`^[ \\t]*${LINE_MARKER}*(?:\\*\\*|__)[^\\n]*?(?:[:：](?:\\*\\*|__)|(?:\\*\\*|__)[:：])[ \\t]+${OPENER}$`, 'u');

/* 줄 앞의 표시와 여는 표시만 있는 자리입니다. 첫 번째 capture group은 줄 앞의 표시입니다. */
const LINE_HEAD = new RegExp(`^[ \\t]*(${LINE_MARKER}*)${OPENER}$`, 'u');

/* 앞 줄이 비었거나 문장, 제목, 표, HTML tag, 가로줄로 끝났는지 봅니다. 그렇지 않으면 이 줄은 앞 문장이 이어지는 줄입니다. */
function previousLineEnds(text, lineStart) {
  if (lineStart === 0) return true;
  const prevStart = text.lastIndexOf('\n', lineStart - 2) + 1;
  const prev = text.slice(prevStart, lineStart - 1).trim();
  if (prev.length === 0) return true;
  if (/^(?:#{1,6}(?:[ \t]|$)|\||<)/u.test(prev) || /[|>]$/u.test(prev) || /^(?:[-*_][ \t]*){3,}$/u.test(prev)) return true;
  return new RegExp(`(?:${SENTENCE_END}|[:：])$`, 'u').test(prev);
}

/*
 * 이 자리가 글, 줄, 문장의 첫머리인지 봅니다. 줄 앞의 목록 표시, 제목 표시, 인용 표시는 건너뜁니다.
 * `options.strict`가 true이면 표 칸의 첫머리, 굵은 글씨로 쓴 항목 이름 바로 뒤, 첫머리에 놓인 굵은 글씨나 link를 여는 표시 바로 뒤도 첫머리로 봅니다. 대신 앞 줄이 문장을 끝내지 않아 문장이 이어지는 줄에서는 줄의 첫머리를 첫머리로 보지 않습니다.
 */
export function isSentenceStart(text, index, options = {}) {
  const lineStart = text.lastIndexOf('\n', index - 1) + 1;
  const head = text.slice(lineStart, index);
  if (options.strict !== true) {
    if (/^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+|#{1,6}[ \t]+|>[ \t]*)*$/u.test(head)) return true;
    return /[.!?]["'”’)\]]*[ \t]+$/u.test(head);
  }
  if (AFTER_SENTENCE_END.test(head)) return true;
  if (/^[ \t]*\|/u.test(head)) return CELL_START.test(head);
  if (AFTER_BOLD_LABEL.test(head)) return true;
  const m = LINE_HEAD.exec(head);
  if (m === null) return false;
  if (m[1].length > 0) return true;
  return previousLineEnds(text, lineStart);
}

/* 따옴표 안을 뺀 글에서 `term-exempt`에 적은 구절이 차지하는 구간입니다. */
function exemptSpans(text, phrases) {
  const spans = [];
  for (const phrase of phrases) {
    if (phrase.length === 0) continue;
    for (let at = text.indexOf(phrase); at !== -1; at = text.indexOf(phrase, at + 1)) spans.push([at, at + phrase.length]);
  }
  return spans;
}

/* 낱말을 찾기 쉬운 형태로 표를 변환한 결과입니다. 규칙 문서를 읽은 뒤에는 표가 달라지지 않으므로 같은 표는 한 번만 변환합니다. */
const prepared = new WeakMap();

/* 앞말에 붙여 쓴 말을 찾는 정규 표현식입니다. 앞말은 한글, 영어 글자, 숫자, `)`, `%` 가운데 하나로 끝나는 말입니다. */
const attached = (form) => new RegExp(`(?<=[가-힣A-Za-z0-9)%])${sourceOf(form)}`, 'gu');

/* 표의 항목을 첫 글자로 묶고 긴 항목부터 정렬합니다. `-`를 앞에 붙인 항목은 `endings`에, `앞말 ~ 뒷말` 항목은 `pairs`에 따로 모읍니다. */
function prepare(map, verbs) {
  const known = prepared.get(map);
  if (known !== undefined) return known;
  const byFirst = new Map();
  const endings = [];
  const pairs = [];
  for (const [key, right] of map) {
    const [left, ...rest] = key.split(PAIR);
    if (rest.length > 0) {
      const after = formsOf(rest.join(PAIR), verbs);
      if (after.length === 0) continue;
      const heads = after.map(headOf);
      const next = lazy(() => new RegExp(after.map(sourceOf).join('|'), 'u'));
      for (const form of formsOf(left, verbs)) {
        const ending = form.kind === 'ending' || form.kind === 'open-ending';
        const first = lazy(() => (ending ? attached(form) : new RegExp(sourceOf(form), 'gu')));
        pairs.push({ entry: { key, right, form: form.text, kind: 'pair' }, head: headOf(form), heads, first, next, start: form.kind.startsWith('start') });
      }
      continue;
    }
    for (const form of formsOf(key, verbs)) {
      const { text, kind } = form;
      const entry = { key, right, form: text, kind };
      if (kind === 'ending' || kind === 'open-ending') {
        endings.push({ entry, pattern: lazy(() => attached(form)) });
        continue;
      }
      if (kind === 'verb') {
        entry.head = form.head;
        entry.pattern = lazy(() => new RegExp(form.verb(), 'uy'));
      }
      /* `쓰다`가 `쓴`으로, `고르다`가 `골라`로 활용하는 것처럼 첫 글자가 달라지는 동사는 활용형의 첫 글자마다 `byFirst`에 추가합니다. */
      const firsts = headOf(form).length === 0 ? new Set([...form.verb().matchAll(/(?:^\(\?:|\|)([가-힣])/gu)].map((m) => m[1])) : [text[0]];
      for (const first of firsts) {
        if (byFirst.has(first)) byFirst.get(first).push(entry);
        else byFirst.set(first, [entry]);
      }
    }
  }
  for (const list of byFirst.values()) list.sort((a, b) => b.form.length - a.form.length);
  const result = { byFirst, endings, pairs };
  prepared.set(map, result);
  return result;
}

/*
 * 여러 낱말 표를 한꺼번에 보고 찾은 자리를 돌려줍니다. 표마다 `{ map, rule }`을 넘깁니다. `verbs: true`를 함께 넘긴 표에서는 `다`로 끝나는 항목의 활용형도 찾습니다.
 * 한 자리에서 여러 항목이 맞으면 가장 긴 항목 하나만 고릅니다. 그래서 `로그인`에서 `로그`를 따로 잡지 않고 `코드 리뷰`에서 `리뷰`를 따로 잡지 않습니다. 다만, `-`를 앞에 붙인 항목과 `앞말 ~ 뒷말` 항목은 따로 찾으므로 다른 항목과 겹칠 수 있습니다. 보고할 때는 `reportFirstPerEntry`가 같은 규칙에서 겹친 자리 가운데 가장 긴 항목만 남깁니다.
 * 따옴표 안과 `term-exempt`에 적은 구절 안에서 찾은 자리는 뺍니다. 기본형으로 적은 동사와 끝에 `-`를 붙인 항목은 그 구절 안에서 시작하기만 해도 뺍니다. 그래서 `term-exempt`에 `사진을 겹쳐`를 적으면 `사진을 겹쳐 보면`의 `겹쳐 보면`도 뺍니다. 앞말과 뒷말을 함께 적은 항목은 둘 가운데 하나만 그 구절 안에 들어도 뺍니다.
 */
export function findTableWords(text, tables, exemptPhrases = []) {
  const plain = stripQuoted(text);
  const sources = tables.filter(({ map }) => map).map(({ map, rule, verbs = false }) => ({ rule, ...prepare(map, verbs) }));

  const hits = [];
  const tail = /[가-힣]*/uy;
  /* 항목이 `at`에서 시작하고 뒤에 이어진 글자까지 맞는지 보고, 맞으면 끝나는 자리를 돌려줍니다. 맞지 않으면 -1입니다. */
  const endOf = (entry, at) => {
    if (entry.kind === 'verb') {
      if (!plain.startsWith(entry.head, at)) return -1;
      const pattern = entry.pattern();
      pattern.lastIndex = at;
      return pattern.test(plain) ? pattern.lastIndex : -1;
    }
    if (!plain.startsWith(entry.form, at)) return -1;
    const end = at + entry.form.length;
    if (entry.kind === 'stem') return end;
    if (entry.kind === 'start-stem') return isSentenceStart(plain, at) ? end : -1;
    tail.lastIndex = end;
    const rest = tail.exec(plain)[0];
    if (entry.kind === 'alone' || entry.kind === 'start') {
      const next = plain[end];
      if (rest.length > 0 || !(next === ' ' || next === '\t' || (next === ',' && entry.kind === 'start'))) return -1;
      return entry.kind === 'alone' || isSentenceStart(plain, at) ? end : -1;
    }
    return REST.test(rest) ? end : -1;
  };
  let next = 0;
  for (const m of plain.matchAll(WORD_START)) {
    const at = m.index;
    if (at < next) continue;
    let best = null;
    for (const { rule, byFirst } of sources) {
      for (const entry of byFirst.get(plain[at]) ?? []) {
        const end = endOf(entry, at);
        if (end > (best?.end ?? at)) best = { ...entry, rule, index: at, end };
      }
    }
    if (best === null) continue;
    next = best.end;
    hits.push(best);
  }
  for (const { rule, endings, pairs } of sources) {
    for (const { entry, pattern } of endings) {
      if (!plain.includes(entry.form)) continue;
      for (const m of plain.matchAll(pattern())) hits.push({ ...entry, rule, index: m.index, end: m.index + m[0].length });
    }
    for (const { entry, head, heads, first, next: after, start } of pairs) {
      if (!plain.includes(head) || !heads.some((other) => plain.includes(other))) continue;
      for (const m of plain.matchAll(first())) {
        if (start && !isSentenceStart(plain, m.index)) continue;
        const from = m.index + m[0].length;
        PAIR_WINDOW.lastIndex = from;
        const between = PAIR_WINDOW.exec(plain)[0];
        const found = heads.some((other) => between.includes(other)) ? after().exec(between) : null;
        if (found === null) continue;
        const at = from + found.index;
        const end = at + found[0].length;
        hits.push({ ...entry, rule, index: m.index, end, parts: [[m.index, from], [at, end]] });
      }
    }
  }

  const spans = exemptSpans(plain, exemptPhrases);
  const open = new Set(['verb', 'stem', 'start-stem', 'open-ending']);
  const exempt = (hit) => (hit.parts ?? [[hit.index, open.has(hit.kind) ? hit.index + 1 : hit.end]]).some(([from, to]) => spans.some(([start, end]) => start <= from && to <= end));
  return hits.filter((hit) => !exempt(hit)).sort((a, b) => a.index - b.index);
}

/* 문맥 낱말 하나를 찾는 정규 표현식 pattern입니다. `배`를 `배포`에서 찾지 않도록 한글 낱말은 뒤에 조사나 어미만 이어진 자리에서 찾습니다. */
function contextSource(word) {
  const literal = escapeRe(word);
  if (/^[가-힣]/u.test(word)) return `(?<![가-힣])${literal}(?=${WORD_REST}(?![가-힣]))`;
  return /^[A-Za-z]/u.test(word) ? `(?<![A-Za-z_])${literal}(?![A-Za-z])` : literal;
}

/* `literal-contexts`의 항목을 찾기 쉬운 형태로 변환한 결과입니다. 같은 표는 한 번만 변환합니다. */
const contextTables = new WeakMap();
function contextsOf(map) {
  if (!contextTables.has(map)) {
    const parts = (side) => side.split('|').map((part) => part.trim()).filter((part) => part.length > 0);
    contextTables.set(map, [...map].filter(([, right]) => parts(right).length > 0).map(([key, right]) => ({ words: parts(key), near: lazy(() => new RegExp(parts(right).map(contextSource).join('|'), 'iu')) })));
  }
  return contextTables.get(map);
}

/*
 * 찾은 말을 글자 그대로의 뜻으로 썼는지 보는 함수를 돌려줍니다. `literal-contexts`에 `렌즈=카메라|안경`처럼 적었으면 `카메라`나 `안경`이 같은 문장에 있을 때 `렌즈`를 글자 그대로의 뜻으로 봅니다.
 * 찾은 말 안에 든 낱말은 문맥 낱말로 보지 않습니다. 그래야 `굴리=공|바퀴`를 적어도 `굴리는 두 바퀴`를 비유 표현으로 알립니다.
 * 제목은 문장으로 나누지 않으므로 그 줄 전체에서 문맥 낱말을 찾습니다.
 */
export function literalUse(text, map) {
  const contexts = contextsOf(map ?? new Map());
  const sentences = lazy(() => sentencesOf(text));
  const around = (index) => {
    const found = sentences().find((sentence) => sentence.index <= index && index < sentence.index + sentence.text.length);
    if (found !== undefined) return [found.index, found.index + found.text.length];
    const end = text.indexOf('\n', index);
    return [text.lastIndexOf('\n', index - 1) + 1, end === -1 ? text.length : end];
  };
  return (hit) => {
    const shown = `${hit.form} ${text.slice(hit.index, hit.end)}`;
    const wanted = contexts.filter(({ words }) => words.some((word) => shown.includes(word)));
    if (wanted.length === 0) return false;
    let [from, to] = around(hit.index);
    let rest = '';
    for (const [start, end] of hit.parts ?? [[hit.index, hit.end]]) {
      rest += `${text.slice(from, start)} / `;
      from = end;
    }
    rest += text.slice(from, Math.max(from, to));
    return wanted.some(({ near }) => near().test(rest));
  };
}

/* 대신 쓸 말이 여럿이면 `또는`으로 나눠 따로 인용합니다. */
export function quoteChoices(right) {
  return right
    .split(/\s+또는\s+/u)
    .map((choice) => choice.trim())
    .filter((choice) => choice.length > 0)
    .map((choice) => JSON.stringify(choice))
    .join(' 또는 ');
}

/* `앞말 ~ 뒷말` 항목으로 찾은 구절을 줄이지 않고 표시할 최대 글자 수입니다. */
const MAX_SHOWN = 40;

/* 표에 적은 꼴이 아니라 글에 쓴 어절을 그대로 돌려줍니다. `앞말 ~ 뒷말` 항목으로 찾은 구절이 40자를 넘으면 `핵심은 … 삭제입니다`처럼 줄입니다. */
export function phraseIn(text, { index, end, parts }) {
  const word = (from, to) => {
    let start = from;
    let stop = to;
    while (start > 0 && /[가-힣A-Za-z0-9]/u.test(text[start - 1])) start -= 1;
    while (stop < text.length && /[가-힣A-Za-z0-9]/u.test(text[stop])) stop += 1;
    return text.slice(start, stop).replace(/\s+/gu, ' ');
  };
  const whole = word(index, end);
  return parts === undefined || whole.length <= MAX_SHOWN ? whole : `${word(...parts[0])} … ${word(...parts[1])}`;
}

/* 같은 규칙에서 찾은 자리가 겹치면 가장 긴 구절만 남깁니다. 그래야 `이는 점검의 중요성을 시사합니다`를 `이는 ~ 시사하다`와 `이는 ~ 중요성을 시사하다`로 두 번 알리지 않습니다. `앞말 ~ 뒷말` 항목은 앞말과 뒷말이 있는 자리만 비교하므로 그 사이에 쓴 다른 표현은 따로 알립니다. `hits`는 앞에 나온 자리부터 정렬한 목록입니다. */
function withoutOverlaps(hits) {
  const partsOf = ({ parts, index, end }) => parts ?? [[index, end]];
  const lengthOf = (hit) => partsOf(hit).reduce((sum, [from, to]) => sum + to - from, 0);
  const overlaps = (a, b) => partsOf(a).some(([from, to]) => partsOf(b).some(([start, end]) => from < end && start < to));
  const rivals = new Map(hits.map((hit) => [hit, []]));
  hits.forEach((hit, at) => {
    for (let next = at + 1; next < hits.length && hits[next].index < hit.end; next += 1) {
      const other = hits[next];
      if (other.rule !== hit.rule || !overlaps(hit, other)) continue;
      rivals.get(hit).push(other);
      rivals.get(other).push(hit);
    }
  });
  const kept = new Set();
  for (const hit of [...hits].sort((a, b) => lengthOf(b) - lengthOf(a))) if (!rivals.get(hit).some((other) => kept.has(other))) kept.add(hit);
  return hits.filter((hit) => kept.has(hit));
}

/* 찾은 자리 가운데 항목마다 가장 앞에 나온 자리 하나만 보고합니다. `describe`는 항목과 실제로 쓴 꼴을 받아 설명을 만듭니다. */
export function reportFirstPerEntry(text, hits, describe) {
  const seen = new Set();
  const out = [];
  for (const hit of withoutOverlaps(hits)) {
    const id = `${hit.rule}\n${hit.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ rule: hit.rule, detail: describe(hit, text.slice(hit.index, hit.end)), line: lineOf(text, hit.index) });
  }
  return out;
}

/* 낱말 하나가 통째로 표의 항목에 걸리는지 봅니다. IT 용어 표에 걸리는 낱말을 `loanword-spelling` 항목에서 건너뛸 때 씁니다. 그래야 두 규칙이 같은 낱말을 서로 다르게 고치라고 알리지 않습니다. */
export function tableCatchesWord(word, tables) {
  const hits = findTableWords(word, tables);
  return hits.some((hit) => hit.index === 0 && hit.end === word.length);
}
