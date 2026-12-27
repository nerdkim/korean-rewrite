/* 규칙 문서에서 자동으로 바꾸기로 정한 낱말을 글에서 찾아 바꿉니다. `auto-replace-rules`에 적은 규칙은 검사기도 같은 함수로 찾습니다. 그래서 따옴표 안이나 주소처럼 바꾸지 않는 곳은 검사기도 이 규칙의 오류로 보고하지 않습니다. */
import { koreanCommentsOf } from './comments.mjs';
import { findVerbs } from './conjugate.mjs';
import { findColons, labelsIn } from './rules/colon.mjs';
import { isSubject } from './rules/native.mjs';
import { findTableWords, isSentenceStart } from './rules/terms.mjs';
import { blankQuoteRegions, escapeRe, fencedBlocks, maskAddresses, proseOf, stripQuoted, unwrapProse } from './text.mjs';

/* `auto-replace-rules`와 `message-replace-rules`에 적을 수 있는 규칙 이름과 그 규칙이 쓰는 표의 이름입니다. */
export const REPLACE_TABLES = {
  'loanword-spelling': 'loanwordSpelling',
  'required-spelling': 'requiredSpelling',
  'known-typo': 'knownTypos',
  transliteration: 'bannedTransliteration',
  'work-expression': 'workExpressions',
  colon: 'colonExempt',
};

/* 표에 적은 글자를 그대로 찾는 규칙입니다. */
const LITERAL_RULES = ['loanword-spelling', 'required-spelling', 'known-typo'];

const firstChoice = (right) => right.split(/\s+또는\s+/u)[0].trim();
const partsOf = (key) => key.split('|').map((part) => part.trim()).filter((part) => part.length > 0);

/* 개발 글에서만 쓰는 영어 용어를 찾는 패턴입니다. `rules` 객체마다 한 번만 만듭니다. */
const devTerms = new WeakMap();
function devTermPattern(rules, everyday) {
  if (!devTerms.has(rules)) {
    const words = [...(rules.bannedTransliteration ?? [])]
      .filter(([key]) => !partsOf(key).some((part) => everyday.has(part)))
      .map(([, right]) => escapeRe(firstChoice(right)));
    devTerms.set(rules, words.length === 0 ? null : new RegExp(`(?<![A-Za-z])(?:${words.join('|')})(?![A-Za-z])`, 'iu'));
  }
  return devTerms.get(rules);
}

/* 업무용 문서와 이미지 파일의 확장자입니다. */
const OFFICE_FILE = /\.(?:xlsx?|docx?|pptx?|hwpx?|pdf|csv|png|jpe?g)$/iu;

/* 답변이 개발을 다루는 글인지 봅니다. 코드가 있거나 개발에서만 쓰는 용어가 하나라도 있으면 개발 글로 봅니다. 사용자가 복사해 쓸 글을 담은 코드 블록과 업무용 문서와 이미지 파일의 이름은 코드로 보지 않습니다. */
function isDevText(text, hits, rules) {
  if (fencedBlocks(text).some((block) => !block.prose)) return true;
  if ([...unwrapProse(text).matchAll(/`([^`\n]+)`/gu)].some(([, code]) => /[A-Za-z]/.test(code) && !OFFICE_FILE.test(code))) return true;
  const everyday = new Set(rules.everydayLoanwords ?? []);
  return hits.some(({ form }) => !everyday.has(form)) || devTermPattern(rules, everyday)?.test(text) === true;
}

/*
 * `work-expression-exempt`에 적은 말이 동사의 목적어나 주어인지 봅니다. 이런 동사는 바꾸지 않습니다.
 * 동사의 바로 앞과 바로 뒤에 있는 말, 같은 문장에서 `을`이나 `를`이 붙은 말 가운데 동사에 가장 가까운 말을 봅니다. 그래서 `책임을 수탁사에게 지우는`과 `수탁사에 지운 책임`에서도 `책임`을 찾습니다.
 * 두 글자 이상으로 적은 말은 `손해배상책임`처럼 그 말로 끝나는 합성어에서도 찾습니다.
 */
function hasExemptObject(text, index, words) {
  const before = text.slice(Math.max(0, index - 60), index).split(/[.!?\n]/u).at(-1);
  const near = /(?<![가-힣])([가-힣]+?)(?:을|를|이|가|은|는|도|만)?\s+$/u.exec(before)?.[1];
  const object = [...before.matchAll(/([가-힣]+)[을를](?=\s)/gu)].at(-1)?.[1];
  const next = /^[가-힣]+[ \t]+([가-힣]+?)(?:을|를|이|가|은|는|도|만|의|으로|로)?(?![가-힣])/u.exec(text.slice(index, index + 40))?.[1];
  return [near, object, next].some((word) => word !== undefined && words.some((exempt) => word === exempt || (exempt.length > 1 && word.endsWith(exempt))));
}

/*
 * `work-expression-contexts`의 항목입니다. `>` 뒤와 `<` 앞에 적은 말이 치환할 표현입니다.
 * `앞말>표현`은 앞말이 표현 바로 앞에 있을 때, `표현<뒷말`은 뒷말이 표현 바로 뒤에 있을 때 적용합니다. `표현<뒷말`의 표현에는 동사를 적을 수 없습니다.
 * `앞말>을 동사`는 앞말이 목적어일 때, `앞말>이 동사`는 앞말이 주어일 때 적용합니다. 조사는 `를`과 `가`로 적어도 됩니다.
 * `>`와 `<` 없이 적은 표현은 조건이 맞는 항목이 없을 때만 적용합니다.
 */
const contexts = new WeakMap();
function contextsOf(rules) {
  const table = rules.workExpressionContexts;
  if (table === undefined) return [];
  if (!contexts.has(table)) {
    const items = [...table].flatMap(([key, to]) => {
      const at = key.search(/[<>]/u);
      if (at === -1) return partsOf(key).map((from) => ({ from, to, always: true }));
      const after = key[at] === '<';
      const sides = [key.slice(0, at).trim(), key.slice(at + 1).trim()];
      const [, particle, expressions] = /^(?:([을를이가])\s+)?(.*)$/u.exec(sides[after ? 0 : 1]);
      const role = { 를: '을', 가: '이' }[particle] ?? particle;
      const names = partsOf(sides[after ? 1 : 0]).map((name) => name.toLowerCase());
      if (names.length === 0) return [];
      /* `#`은 숫자를 뜻합니다. `#일`은 `3일`과 `30 일`을 모두 찾습니다. */
      const words = names.map((name) => escapeRe(name).replaceAll('#', '\\d[\\d,.]*\\s?')).join('|');
      const near = new RegExp(after ? `^\\s+(?:${words})` : `(?<![가-힣])(?:${words})\\s+$`, 'iu');
      return partsOf(expressions).map((from) => ({ from, to, names, role, after, near }));
    });
    contexts.set(table, [...items.filter(({ always }) => !always), ...items.filter(({ always }) => always)]);
  }
  return contexts.get(table);
}

/* 어절이 이 글자로 끝나면 다른 동사로 봅니다. `에서`로 끝난 어절은 조사가 붙은 말이므로 동사로 보지 않습니다. */
const PREDICATE = /[가-힣](?:다|는|던|고|며|면|(?<!에)서|지만|므로|려고|다가|거나|도록|한|된|할|될|하여|되어|해|돼)$/u;

/* 목적어나 주어를 찾을 때 동사 앞에서 확인할 어절 수입니다. */
const MAX_WORDS_BEFORE = 6;

/* 한 글자로 적은 `키`를 `쿠키`에서 찾지 않도록 앞에 한글이 붙었는지 봅니다. */
const endsWithName = (text, name) => text.endsWith(name) && (name.length > 1 || !/[가-힣]/u.test(text.at(-2) ?? ''));

/*
 * `names`에 적은 말이 동사의 목적어(`을`)나 주어(`이`)인지 봅니다. 동사에서 가까운 어절부터 봅니다.
 * 다른 목적어나 동사, 쉼표가 먼저 나오면 그 앞의 말은 이 동사와 함께 쓴 말이 아니므로 멈춥니다. 주어를 찾을 때는 다른 주어가 나와도 멈춥니다.
 * `은`, `는`, `도`, `만`이 붙은 말도 목적어나 주어로 봅니다. 다만, 목적어를 찾을 때 그 말과 동사 사이에 `사용자가`, `영어로`, `파일에` 같은 말이 있으면 목적어로 보지 않습니다. 목적어가 아닐 수 있기 때문입니다.
 */
function hasArgument(before, names, role) {
  const words = before.split(/[.!?;:\n][*_)"'”’]*(?=\s|$)/u).at(-1).toLowerCase().trim().split(/\s+/u);
  let topic = true;
  for (let i = words.length - 1; i >= Math.max(0, words.length - MAX_WORDS_BEFORE); i -= 1) {
    const word = words[i];
    const [, noun, particle] = /^(.+?)(을|를|이|가|은|는|도|만)$/u.exec(word) ?? [];
    const marked = role === '을' ? /[을를]/u : /[이가]/u;
    if (noun !== undefined && (marked.test(particle) || (topic && /[은는도만]/u.test(particle)))
      && names.some((name) => endsWithName([...words.slice(0, i), noun].join(' '), name))) return true;
    if (/[을를,]$/u.test(word) || PREDICATE.test(word) || (role === '이' && isSubject(word))) return false;
    if (role === '을' && (isSubject(word) || /(?:로|에)$/u.test(word))) topic = false;
  }
  return false;
}

/* 실무 표현으로 바꿀 자리를 찾습니다. `work-expression-contexts`에 조건이 맞는 항목이 있으면 그 항목을 적용하고, 없으면 `work-expressions`에 적은 말로 바꿉니다. */
function workExpressionHits(text, masked, rules) {
  const exempt = rules.workExpressionExempt ?? [];
  const table = rules.workExpressions ?? new Map();
  const isVerb = (from) => from.endsWith('다');
  const literal = (from, to, fits = () => true) =>
    [...masked.matchAll(new RegExp(`(?<![가-힣])${escapeRe(from)}`, 'gu'))].filter(({ index }) => fits(index)).map(({ index }) => ({ from, to, index, label: [from, to] }));

  /* `다`로 끝나지 않는 항목은 활용하지 않는 말이므로 글자 그대로 찾습니다. 한 자리에 여러 항목이 맞으면 가장 긴 항목을 고릅니다. */
  const own = new Map();
  for (const { from, to, always, after, near } of contextsOf(rules).filter(({ from }) => !isVerb(from)).sort((a, b) => b.from.length - a.from.length)) {
    const fits = (index) => always || near.test(after ? masked.slice(index + from.length, index + from.length + 40) : masked.slice(Math.max(0, index - 40), index));
    for (const hit of literal(from, to, fits)) if (!own.has(hit.index)) own.set(hit.index, hit);
  }
  const phrases = [...[...own.values()].filter(({ to }) => to.length > 0), ...[...table].filter(([from]) => !isVerb(from)).flatMap(([from, to]) => literal(from, to)).filter(({ index }) => !own.has(index))]
    .sort((a, b) => a.index - b.index);

  /* 동사의 앞말은 활용하지 않는 말을 먼저 치환한 글에서 찾습니다. `3일 안으로 다가오면`에서는 `안으로`를 `내로`로 치환하므로 `내로`를 `다가오다`의 앞말로 봅니다. */
  const before = (index) => {
    const start = Math.max(0, index - 80);
    return phrases.filter((hit) => hit.index >= start && hit.index + hit.from.length <= index)
      .reduceRight((out, hit) => out.slice(0, hit.index - start) + hit.to + out.slice(hit.index - start + hit.from.length), masked.slice(start, index));
  };
  const decided = new Map();
  for (const { from, to, always, names, role, after, near } of contextsOf(rules)) {
    if (!isVerb(from) || after) continue;
    for (const hit of findVerbs(masked, new Map([[from, to.length > 0 ? to : '하다']]), exempt)) {
      if (decided.has(hit.index)) continue;
      /* `work-expression-exempt`에 적은 낱말은 조건이 없는 항목에서만 봅니다. 조건을 적은 항목은 그 낱말과 함께 쓴 동사를 어떻게 바꿀지 따로 정한 것이기 때문입니다. */
      if (always ? hasExemptObject(masked, hit.index, exempt) : !(role === undefined ? near.test(before(hit.index)) : hasArgument(before(hit.index), names, role))) continue;
      decided.set(hit.index, to.length > 0 ? { from: hit.from, to: hit.to, index: hit.index, label: [from, to] } : null);
    }
  }
  /* `^`를 붙인 항목은 사람 이름인 `지우는`처럼 문장 첫머리에 있을 때만 바꾸지 않을 말입니다. */
  const atStart = exempt.filter((word) => word.startsWith('^')).map((word) => word.slice(1));
  const verbs = findVerbs(masked, table, exempt)
    .filter(({ index }) => !decided.has(index) && !hasExemptObject(masked, index, exempt) && !(atStart.some((word) => masked.startsWith(word, index)) && isSentenceStart(text, index)))
    .map(({ key, from, to, index }) => ({ from, to, index, label: [key, table.get(key)] }));
  return [...phrases, ...[...decided.values()].filter((hit) => hit !== null), ...verbs];
}

/* 규칙 하나가 바꿀 자리를 모두 찾습니다. `label`은 무엇을 바꿨는지 알릴 때 쓰는 표의 항목입니다. */
function hitsOf(rule, text, masked, rules, target, options) {
  if (rule === 'work-expression') return workExpressionHits(text, masked, rules);
  if (rule === 'colon') {
    /* 줄 끝의 콜론만 바꿉니다. 문장 뒤의 콜론은 마침표로 바꾸고 이름표 뒤의 콜론은 지웁니다. */
    return findColons(masked, rules, { raw: text, target, labels: labelsIn(options.request, rules) }).filter(({ atEnd }) => atEnd)
      .map(({ index, sentence }) => ({ from: text[index], to: sentence ? '.' : '', index, label: [':', sentence ? '.' : ''] }));
  }
  const table = rules[REPLACE_TABLES[rule]] ?? new Map();
  if (table.size === 0) return [];
  if (rule === 'transliteration') {
    const hits = findTableWords(masked, [{ map: table, rule }], rules.termExempt ?? []).filter(({ right }) => right.length > 0);
    if (hits.length === 0 || (target === 'chat' && !isDevText(`${options.context ?? ''}${text}`, hits, rules))) return [];
    const capital = Array.isArray(rules.lowercaseStartExempt);
    return hits.map(({ form, right, index }) => {
      const word = firstChoice(right);
      const shown = capital && isSentenceStart(text, index, { strict: true }) ? word[0].toUpperCase() + word.slice(1) : word;
      return { from: form, to: /[A-Za-z]/.test(text[index - 1] ?? '') ? ` ${shown}` : shown, index, label: [form, word] };
    });
  }
  const found = [];
  for (const [from, to] of table) {
    if (to.length === 0 || options.keep?.has(from) || options.skip?.(from, rule)) continue;
    for (let at = masked.indexOf(from); at !== -1; at = masked.indexOf(from, at + from.length)) found.push({ from, to, index: at, label: [from, to] });
  }
  return found;
}

/* 회사 이름입니다. 회사가 등록한 이름의 표기는 바꾸지 않습니다. */
const COMPANY = /(?:주식회사|유한회사|\(주\)|㈜)[ \t]*[가-힣A-Za-z0-9]+|[가-힣A-Za-z0-9]+(?<![을를은는이가에의로와과])[ \t]*(?:주식회사|유한회사|\(주\)|㈜)/gu;

/* 코드, 문서의 인용 구간, 따옴표 안, 주소, 회사 이름처럼 바꾸면 안 되는 곳을 공백으로 가린 글을 돌려줍니다. 사용자가 복사해 쓸 글을 담은 코드 블록은 가리지 않습니다. 글자 위치는 원문과 같습니다. */
export function maskProtected(text, rules, target, path) {
  const visible = target === 'comment' ? koreanCommentsOf(text, path ?? '') : text;
  const prose = target === 'doc' ? blankQuoteRegions(visible, rules.quoteMarker) : visible;
  return maskAddresses(stripQuoted(proseOf(prose))).replace(COMPANY, (name) => ' '.repeat(name.length));
}

/* 낱말의 마지막 글자에 받침이 있는지 확인합니다. 받침이 없으면 `none`, `ㄹ`이면 `rieul`, 그 밖의 받침이면 `other`를 돌려줍니다. 마지막 글자가 한글이 아니면 null입니다. */
function finalSound(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (!(code >= 0 && code <= 11171)) return null;
  const final = code % 28;
  return final === 0 ? 'none' : final === 8 ? 'rieul' : 'other';
}

/* 받침이 있던 낱말이 받침 없는 낱말로 바뀔 때 고칠 조사와 고친 꼴입니다. */
const TO_VOWEL = [
  [/^은(?=$|커녕)/u, '는'],
  [/^이$/u, '가'],
  [/^을$/u, '를'],
  [/^과(?=$|의|는|도|만)/u, '와'],
  [/^이(?=나$|나마|랑|라|란|든)/u, ''],
  [/^이었/u, '였'],
  [/^이어(?=서|야|도)/u, '여'],
  [/^이에요/u, '예요'],
];

/* 받침이 없던 낱말이 받침 있는 낱말로 바뀔 때 고칠 조사와 고친 꼴입니다. */
const TO_CONSONANT = [
  [/^는(?=$|커녕)/u, '은'],
  [/^가$/u, '이'],
  [/^를$/u, '을'],
  [/^와(?=$|의|는|도|만)/u, '과'],
  [/^(?=(?:나|다|고|며|면|자|죠|네요)$|나마|랑|라|란|든|지만|므로|니까)/u, '이'],
  [/^였/u, '이었'],
  [/^여(?=서|야|도)/u, '이어'],
  [/^예요/u, '이에요'],
];

/* 낱말을 바꾸면 그 낱말에 붙은 조사도 새 낱말의 받침에 맞춥니다. */
export function fitParticle(rest, from, to) {
  const before = finalSound(from);
  const after = finalSound(to);
  if (before === null || after === null || before === after) return rest;
  /* 받침이 없거나 `ㄹ` 받침이면 `으로` 대신 `로`를 씁니다. */
  if (before === 'other' && /^으로/u.test(rest)) return rest.slice(1);
  if (after === 'other' && /^로(?=$|는|도|써|서|의|만|부터)/u.test(rest)) return `으${rest}`;
  if ((before === 'none') === (after === 'none')) return rest;
  for (const [re, fixed] of after === 'none' ? TO_VOWEL : TO_CONSONANT) {
    if (re.test(rest)) return rest.replace(re, fixed);
  }
  return rest;
}

/* 바꿀 자리를 앞에서부터 찾아 돌려주며, 한 자리에 여러 항목이 맞으면 가장 긴 항목을 고릅니다. `options.tables`를 지정하면 그 규칙의 표만 사용하고, 지정하지 않으면 `auto-replace-rules`에 적은 규칙의 표를 사용합니다. `options.keep`에는 `wordsIn`이 요청에서 모은 낱말을 넘기며, 이 낱말은 찾지 않습니다. `options.before`는 편집하기 전의 글이고 이 글에 이미 있던 줄은 그대로 둡니다. `options.skip`이 true를 돌려주는 낱말도 찾지 않습니다. `options.context`는 같은 답변의 앞부분이며 개발 글인지 판단할 때만 봅니다. */
export function findReplacements(text, rules, target = 'chat', options = {}) {
  if (typeof text !== 'string' || text.length === 0 || text !== text.normalize('NFC')) return [];
  /* 같은 자리에 길이가 같은 항목이 둘이면 영어 원어로 바꾸는 항목을 고릅니다. */
  const names = (options.tables ?? rules.autoReplaceRules ?? [])
    .filter((name) => Object.hasOwn(REPLACE_TABLES, name))
    .sort((a, b) => Number(b === 'transliteration') - Number(a === 'transliteration'));
  if (names.length === 0) return [];
  const masked = maskProtected(text, rules, target, options.path);
  const found = names.flatMap((rule) => hitsOf(rule, text, masked, rules, target, options));
  found.sort((a, b) => a.index - b.index || b.from.length - a.from.length);

  const oldLines = typeof options.before === 'string' ? new Set(options.before.split('\n').map((line) => line.trim())) : null;
  const lineAt = (index) => {
    const end = text.indexOf('\n', index);
    return text.slice(text.lastIndexOf('\n', index - 1) + 1, end === -1 ? text.length : end);
  };
  /* `options.range`를 주면 이번에 고친 부분의 낱말만 바꿉니다. 코드 블록이나 주석 안인지는 글 전체를 보고 판단합니다. */
  const [first, last] = options.range ?? [0, text.length];
  const hits = [];
  let next = 0;
  for (const hit of found) {
    if (hit.index < first || hit.index + hit.from.length > last) continue;
    if (hit.index < next || oldLines?.has(lineAt(hit.index).trim())) continue;
    hits.push(hit);
    next = hit.index + hit.from.length;
  }
  return hits;
}

/* 글에서 정해진 낱말을 모두 바꾸고, 바꾼 글과 함께 무엇을 몇 번 바꿨는지 돌려줍니다. */
export function applyReplacements(text, rules, target = 'chat', options = {}) {
  const hits = findReplacements(text, rules, target, options);
  if (hits.length === 0) return { text, changes: [] };
  const changes = new Map();
  let out = '';
  let at = 0;
  for (const { from, to, index, label } of hits) {
    const end = index + from.length;
    const rest = /^[가-힣]*/u.exec(text.slice(end, options.range?.[1]))[0];
    /* 바로 뒤에 바꿀 낱말이 이어지면 그 낱말은 조사로 보지 않습니다. */
    const fitted = hits.some((hit) => hit.index === end) ? '' : fitParticle(rest, from, to);
    out += text.slice(at, index) + to + fitted;
    at = fitted === '' ? end : end + rest.length;
    const key = label.join('=');
    changes.set(key, { from: label[0], to: label[1], count: (changes.get(key)?.count ?? 0) + 1 });
  }
  return { text: out + text.slice(at), changes: [...changes.values()] };
}

/* 외래어 표기, 프로젝트 표기, 오타 표에 있는 낱말 가운데 사용자가 요청에 직접 쓴 낱말을 모읍니다. 사용자가 표기를 물었을 때 이 낱말을 바꾸면 답변의 뜻이 달라지므로 바꾸지 않습니다. */
export function wordsIn(request, rules) {
  const words = new Set();
  if (typeof request !== 'string' || request.length === 0) return words;
  const text = request.normalize('NFC');
  for (const rule of LITERAL_RULES) {
    for (const from of rules[REPLACE_TABLES[rule]]?.keys() ?? []) if (text.includes(from)) words.add(from);
  }
  return words;
}

/* 요청에 이 낱말이 하나라도 있는지 봅니다. */
export const mentions = (request, words) => typeof request === 'string' && (words ?? []).some((word) => request.normalize('NFC').includes(word));

/* 사용자가 글을 다듬어 달라고 하거나 일반 독자가 읽을 글을 부탁한 요청인지 봅니다. 다듬은 글에는 사용자가 쓴 표기가 들어 있고, 일반 독자가 읽을 글에는 IT 용어를 영어로 쓰지 않습니다. 그래서 이런 요청의 답변에서는 음차, 실무 표현, 콜론을 바꾸지 않습니다. */
export const asksForWording = (request, rules) => mentions(request, rules.wordingRequests) || mentions(request, rules.generalReaderRequests);

/* 무엇을 무엇으로 바꿨는지 적습니다. 콜론처럼 대신 쓸 말 없이 삭제한 글자는 삭제했다고 적습니다. */
export const changeLabel = ({ from, to }) => (to.length > 0 ? `${JSON.stringify(from)} → ${JSON.stringify(to)}` : `${JSON.stringify(from)} 삭제`);

/* Claude에게 무엇을 바꿨는지 알리는 문장을 만듭니다. 같은 낱말을 같은 말로 바꾼 곳은 횟수를 합쳐 한 번만 알립니다. */
export function describeChanges(changes, where) {
  const merged = new Map();
  for (const { from, to, count } of changes) {
    const key = `${from}=${to}`;
    merged.set(key, { from, to, count: (merged.get(key)?.count ?? 0) + count });
  }
  const list = [...merged.values()].map((change) => `${changeLabel(change)} ${change.count}곳`).join(', ');
  return `Hook이 ${where}의 낱말을 규칙 문서에 정한 대로 변경했습니다(${list}). 도구는 변경한 글로 실행됩니다.`;
}
