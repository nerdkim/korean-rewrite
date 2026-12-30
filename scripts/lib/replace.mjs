/* 규칙 문서에서 자동으로 바꾸기로 정한 낱말을 글에서 찾아 바꿉니다. `auto-replace-rules`에 적은 규칙은 검사기도 같은 함수로 찾습니다. 그래서 따옴표 안이나 주소처럼 바꾸지 않는 곳은 검사기도 이 규칙의 오류로 보고하지 않습니다. */
import { koreanCommentsOf } from './comments.mjs';
import { findVerbs, targetWord } from './conjugate.mjs';
import { findClosingAdverbs } from './rules/closing.mjs';
import { findColons, labelsIn } from './rules/colon.mjs';
import { isSubject } from './rules/native.mjs';
import { findTableWords, isSentenceStart } from './rules/terms.mjs';
import { blankQuoteRegions, escapeRe, fencedBlocks, maskAddresses, proseOf, stripFences, stripQuoted, unwrapProse } from './text.mjs';

/* `auto-replace-rules`와 `message-replace-rules`에 적을 수 있는 규칙 이름과 그 규칙이 쓰는 표의 이름입니다. */
export const REPLACE_TABLES = {
  'loanword-spelling': 'loanwordSpelling',
  'required-spelling': 'requiredSpelling',
  'known-typo': 'knownTypos',
  transliteration: 'bannedTransliteration',
  'work-expression': 'workExpressions',
  'past-tense': 'pastTenseForms',
  'closing-adverb': 'closingAdverbs',
  colon: 'colonExempt',
};

/* 사용자가 부탁한 글이 든 답변에서도 Claude의 작업 보고에는 적용할 규칙입니다. */
export const REPORT_RULES = ['work-expression', 'past-tense'];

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
 * 앞말을 `-인지`처럼 적으면 그 글자로 끝나는 어절에 모두 적용합니다. 주어를 찾을 때는 조사 없이 그 글자로 끝난 어절도 주어로 봅니다. 그래서 `무엇인지 흐려서`와 `누구인지가 흐려서`를 한 항목으로 찾습니다.
 * 앞말을 `^`로 적으면 표현이 문장, 제목, 목록 항목, 표 칸의 첫머리나 쉼표, 콜론, 괄호 뒤에 있을 때 적용합니다.
 * `*>을 동사`는 조사 `을`이나 `를`이 붙은 목적어가 있으면 모두 적용합니다. 앞에 적은 항목에 없는 목적어와 함께 쓴 동사를 치환하지 않게 할 때 적습니다.
 * `@latin`은 영어 낱말을 뜻합니다. `@latin 결과`처럼 뒤에 다른 말을 붙일 수 있습니다. 동사의 앞말로 적으면 코드와 인용한 말도 영어 낱말로 봅니다.
 * `깨진 *`은 `깨진 link`처럼 `깨진`이 꾸미는 말을 뜻합니다.
 * `#`은 숫자를 뜻합니다. `#일`은 `3일`과 `30 일`을 모두 찾습니다.
 * `>`와 `<` 없이 적은 표현은 조건이 맞는 항목이 없을 때만 적용합니다.
 */
const LATIN = '@latin';
const ANY = '*';
const DESCRIBED = ' *';
const nameSource = (name) => {
  if (name.endsWith(DESCRIBED)) return `${nameSource(name.slice(0, -DESCRIBED.length))}(?:\\s\\S+){1,3}`;
  if (name.startsWith('-')) return `[가-힣A-Za-z0-9]*${escapeRe(name.slice(1))}`;
  if (name.startsWith(LATIN)) return `[A-Za-z0-9\\uFFFC][^\\s가-힣]*${escapeRe(name.slice(LATIN.length))}`;
  return escapeRe(name).replaceAll('#', '\\d[\\d,.]*\\s?');
};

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
      /* 바로 앞이나 뒤에서 찾을 말이 없으면 어느 글자와도 맞지 않는 패턴을 씁니다. */
      const words = names.filter((name) => name !== '^' && name !== ANY).map(nameSource).join('|') || '(?!)';
      const first = names.includes('^') ? '|(?:^|[.!?,:;(|\\n]|\\d\\))[\\s*_>#-]*$' : '';
      const near = new RegExp(after ? `^\\s+(?:${words})` : `(?<![가-힣])(?:${words})\\s+$${first}`, 'iu');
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

/*
 * 글이 이 앞말로 끝나는지 봅니다. 한 글자로 적은 `키`를 `쿠키`에서 찾지 않도록 앞에 한글이 붙었는지도 봅니다. `-는지`처럼 적은 앞말은 어절의 끝부분만 봅니다. `(#46)`처럼 영어 낱말 뒤에 붙은 괄호는 영어 낱말로 봅니다.
 * `실패한 *`은 `실패한` 뒤에 세 어절까지 붙은 말을 찾습니다. 다만, `실패한 작업의 기록`처럼 그 사이에 조사가 붙은 어절이 있으면 `실패한`이 `기록`을 꾸미지 않으므로 찾지 않습니다.
 */
function endsWithName(text, name) {
  if (name.endsWith(DESCRIBED)) {
    const words = text.split(/\s+/u);
    return [1, 2, 3].some((size) => endsWithName(words.slice(0, -size).join(' '), name.slice(0, -DESCRIBED.length)) && words.slice(-size, -1).every((word) => !/[의을를이가은는에로고며와과]$/u.test(word)));
  }
  if (name.startsWith('-')) return text.endsWith(name.slice(1));
  if (name.startsWith(LATIN)) {
    const rest = name.slice(LATIN.length);
    return text.endsWith(rest) && /[a-z0-9)\uFFFC]$/u.test(text.slice(0, text.length - rest.length));
  }
  return text.endsWith(name) && (name.length > 1 || !/[가-힣]/u.test(text.at(-2) ?? ''));
}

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
    if (noun !== undefined && marked.test(particle) && names.includes(ANY)) return true;
    if (role === '이' && names.some((name) => name.startsWith('-') && word.endsWith(name.slice(1)))) return true;
    if (noun !== undefined && (marked.test(particle) || (topic && /[은는도만]/u.test(particle)))
      && names.some((name) => endsWithName([...words.slice(0, i), noun].join(' '), name))) return true;
    if (/[을를,]$/u.test(word) || PREDICATE.test(word) || (role === '이' && isSubject(word))) return false;
    if (role === '을' && (isSubject(word) || /(?:로|에)$/u.test(word))) topic = false;
  }
  return false;
}

/* 한글 글자의 받침 번호입니다. `ㅂ`은 17, `ㅆ`은 20입니다. */
const finalOf = (ch) => (ch.charCodeAt(0) - 0xac00) % 28;

/* `이번에는`, `지금도`, `그래도`, `다만`처럼 `은`, `는`, `도`, `만`으로 끝나지만 문장에서 다루는 대상이 아닌 부사어입니다. */
const ADVERBIAL = /(?:에|에서|에게|로|까지|부터|보다)[은는도만]$|^(?:이번|지금|현재|당장|우선|일단|아직|오늘|당분간|다음|그래|다)[은는도만]$/u;

/* `고치는`, `같은`, `있을`처럼 뒤에 오는 말을 꾸미는 동사와 형용사입니다. 받침이 있는 글자에 `는`이 붙은 말은 모두 동사이므로 여기에 적지 않습니다. */
const MODIFIER = /(?:하|되|시키|쓰|나오|들어가|들어오|돌아가|불러오|가져오|가리키|일으키|다루|바꾸|고치|지우|옮기|남기|넘기|맞추|멈추|생기|걸리|보이|쌓이|만드|모르|따르|부르|누르|고르|나타나|나타내|끝나|보내|알리|빠지|겹치|바뀌|막히|열리|닫히|쓰이|어지|아지|여지|해지|려지|라지|깨지)는$|^(?:가|오|나|주|두|보|지|사)는$|(?:받|않)은$|^(?:같|작|많|적|남|높|낮|맞|좋|읽|얻|놓|맡|붙|짧|깊|넓|좁|늦|닫|막|넣|찾)은$|(?:있|없|않)을$|^(?:막|받|찾|넣|읽|적|남|놓|맡|묻|맞|얻|잡|같)을$/u;

/* `오류 3건은`과 `오류 5건 가운데 두 건은`에서 `오류`를 찾을 때 삭제하는 말입니다. */
const COUNTED = /(?:들|(?:^|\s)(?:\d[\d,.]*|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|여러|몇)\s?(?:건|개|곳|가지|줄|종|군데)|\s(?:가운데|중|중에서))$/u;

/* `나머지는`처럼 앞에서 말한 대상을 가리키는 말입니다. `3건은`에서는 `COUNTED`로 `3건`을 삭제하면 빈 글만 남으므로 빈 글도 찾습니다. */
const REFERENCE = /(?:^|\s)(?:나머지|일부|이것|그것|둘|하나)?$/u;

/* 어절이 문장에서 다루는 대상(`topic`)인지, 목적어(`object`)인지, 절의 끝(`end`)인지 봅니다. `관리자 화면 오류:`처럼 콜론을 붙인 이름표도 문장에서 다루는 대상으로 봅니다. */
function roleOf(word) {
  const bare = word.replace(/[,*_)"'”’]+$/u, '');
  if (ADVERBIAL.test(bare)) return '';
  if (MODIFIER.test(bare) || (/[가-힣]는$/u.test(bare) && finalOf(bare.at(-2)) > 0) || /지만$/u.test(bare)) return 'end';
  if (/.(?:[은는도만]|:)$/u.test(bare)) return 'topic';
  if (/.[을를]$/u.test(bare)) return 'object';
  return PREDICATE.test(bare) || word.endsWith(',') ? 'end' : '';
}

/*
 * 변경하지 않을 목적어(`names`)를 앞 절이나 앞 문장에 적었는지 봅니다. `오류는 작업 범위가 아니어서 그대로 두었습니다`와 `오류가 남아 있습니다. 일단 그대로 두었습니다`를 찾습니다.
 * 동사와 같은 절에 다른 목적어가 있으면 앞 절은 보지 않습니다. `오류는 수정했고 가격은 정하지 않으셔서`처럼 `-고`나 `-며`로 이은 뒤 절에서 다른 대상을 다루면 뒤 절만 봅니다. 다만, `나머지는`이나 `재현되지 않는 2건은`처럼 앞에서 말한 대상을 가리키는 말만 있으면 앞 절도 봅니다.
 */
function leavesNamed(before, names) {
  const [sentence, previous = []] = before.toLowerCase().split(/(?<=[.!?][*_)"'”’]*)\s+|\n\s*/u).reverse().map((text) => text.trim().split(/\s+/u));
  /* 조사를 떼어 낸 말과 여기서 건수까지 삭제한 말입니다. */
  const headsOf = (words, i) => {
    const head = [...words.slice(0, i), words[i].replace(/[,*_)"'”’]+$/u, '').replace(/(?:[은는을를이가도만의로와과]|:)$/u, '')].join(' ');
    let bare = head;
    while (COUNTED.test(bare)) bare = bare.replace(COUNTED, '');
    return [head, bare];
  };
  const named = (words, start, roles) => words.some((word, i) => i >= start && (roles === undefined || roles.includes(roleOf(word))) && headsOf(words, i).some((head) => names.some((name) => endsWithName(head, name))));
  /* `2건`을 삭제했을 때 `재현되지 않는`, `관리자 화면의`, `다른`, `수정하고`, `이번에는`처럼 명사가 아닌 말로 끝나면 앞에서 말한 대상을 가리킨다고 봅니다. */
  const refers = (words, i) => {
    const [head, bare] = headsOf(words, i);
    const last = bare.split(' ').at(-1);
    return REFERENCE.test(bare) || (bare !== head && (roleOf(last) !== '' || ADVERBIAL.test(last) || /의$|^다른$/u.test(last)));
  };
  const others = (start, roles) => sentence.some((word, i) => i >= start && roles.includes(roleOf(word)) && !refers(sentence, i));
  const own = sentence.findLastIndex((word) => roleOf(word) === 'end') + 1;
  if (named(sentence, own, ['topic', 'object'])) return true;
  if (others(own, ['topic', 'object'])) return false;
  const scope = sentence.findLastIndex((word, i) => /[고며],?$/u.test(word) && others(i + 1, ['topic'])) + 1;
  if (named(sentence, scope, ['topic', 'object'])) return true;
  return !others(scope, ['topic']) && (named(sentence, 0) || named(previous, 0));
}

/* 실무 표현으로 바꿀 자리를 찾습니다. `work-expression-contexts`에 조건이 맞는 항목이 있으면 그 항목을 적용하고, 없으면 `work-expressions`에 적은 말로 바꿉니다. */
function workExpressionHits(text, masked, rules) {
  const exempt = rules.workExpressionExempt ?? [];
  const table = rules.workExpressions ?? new Map();
  const isVerb = (from) => from.endsWith('다');
  /* `work-expression-exempt`에 적은 더 긴 구절에 든 말은 치환하지 않습니다. 그래서 `지켜보는 가운데`의 `지켜보는`은 `모니터링 중인`으로 치환하지 않습니다. */
  const inExempt = (from, index) => exempt.some((phrase) => {
    const at = phrase.length > from.length ? phrase.indexOf(from) : -1;
    return at !== -1 && masked.startsWith(phrase, index - at);
  });
  const literal = (from, to, fits = () => true) =>
    [...masked.matchAll(new RegExp(`(?<![가-힣])${escapeRe(from)}`, 'gu'))].filter(({ index }) => fits(index) && !inExempt(from, index)).map(({ index }) => ({ from, to, index, label: [from, to] }));

  /* `다`로 끝나지 않는 항목은 활용하지 않는 말이므로 글자 그대로 찾습니다. 한 자리에 여러 항목이 맞으면 가장 긴 항목을 고릅니다. */
  const own = new Map();
  for (const { from, to, always, names, role, after, near } of contextsOf(rules).filter(({ from }) => !isVerb(from)).sort((a, b) => b.from.length - a.from.length)) {
    const fits = (index) => {
      if (always) return true;
      if (after) return near.test(masked.slice(index + from.length, index + from.length + 40));
      return role === undefined ? near.test(masked.slice(Math.max(0, index - 40), index)) : hasArgument(masked.slice(Math.max(0, index - 80), index), names, role);
    };
    for (const hit of literal(from, to, fits)) if (!own.has(hit.index)) own.set(hit.index, hit);
  }
  const phrases = [...[...own.values()].filter(({ to }) => to.length > 0), ...[...table].filter(([from]) => !isVerb(from)).flatMap(([from, to]) => literal(from, to)).filter(({ index }) => !own.has(index))]
    .sort((a, b) => a.index - b.index);

  /* 동사의 앞말은 활용하지 않는 말을 먼저 치환한 글에서 찾습니다. `3일 안으로 다가오면`에서는 `안으로`를 `내로`로 치환하므로 `내로`를 `다가오다`의 앞말로 봅니다. */
  const before = (index, size = 80) => {
    const start = Math.max(0, index - size);
    /* 코드와 따옴표로 감싼 말은 `masked`에서 공백이 됩니다. 그 앞의 말을 동사 바로 앞의 말로 보지 않도록 공백 대신 다른 글자를 넣습니다. */
    const shown = masked.slice(start, index).replace(/ /gu, (space, at) => (/\s/u.test(text[start + at]) ? space : '\uFFFC'));
    return phrases.filter((hit) => hit.index >= start && hit.index + hit.from.length <= index)
      .reduceRight((out, hit) => out.slice(0, hit.index - start) + hit.to + out.slice(hit.index - start + hit.from.length), shown);
  };
  const decided = new Map();
  for (const { from, to, always, names, role, after, near } of contextsOf(rules)) {
    if (!isVerb(from) || after) continue;
    for (const hit of findVerbs(masked, new Map([[from, to.length > 0 ? to : '하다']]), exempt)) {
      if (decided.has(hit.index)) continue;
      /* `work-expression-exempt`에 적은 낱말은 조건이 없는 항목에서만 봅니다. 조건을 적은 항목은 그 낱말과 함께 쓴 동사를 어떻게 바꿀지 따로 정한 것이기 때문입니다. */
      const fits = always ? !hasExemptObject(masked, hit.index, exempt)
        : role === undefined ? near.test(before(hit.index))
          : hasArgument(before(hit.index), names, role) || (to.length === 0 && role === '을' && !names.includes(ANY) && leavesNamed(before(hit.index, 200), names));
      if (!fits) continue;
      decided.set(hit.index, to.length > 0 ? { from: hit.from, to: hit.to, index: hit.index, label: [from, targetWord(to)] } : null);
    }
  }
  /* `^`를 붙인 항목은 사람 이름인 `지우는`처럼 문장 첫머리에 있을 때만 바꾸지 않을 말입니다. */
  const atStart = exempt.filter((word) => word.startsWith('^')).map((word) => word.slice(1));
  const verbs = findVerbs(masked, table, exempt)
    .filter(({ index }) => !decided.has(index) && !hasExemptObject(masked, index, exempt) && !(atStart.some((word) => masked.startsWith(word, index)) && isSentenceStart(text, index)))
    .map(({ key, from, to, index }) => ({ from, to, index, label: [key, targetWord(table.get(key))] }));
  return [...phrases, ...[...decided.values()].filter((hit) => hit !== null), ...verbs];
}

/* 백틱이나 따옴표로 인용한 말 뒤에 조사가 붙은 곳입니다. 어느 표현을 어떻게 수정했는지 설명하는 문장에 나옵니다. */
const QUOTED_WORD = /[`'"’”」』](?:이?라는|이?라고|으로|로|을|를|은|는|이|가|과|와|의|에서|도|만)(?![가-힣])/u;

/* `고쳤습니다`나 `고치겠습니다`처럼 `ㅆ` 받침 뒤에 `습니다`가 붙은 어절인지 봅니다. */
const tellsDeed = (word) => word.length > 3 && word.endsWith('습니다') && finalOf(word.at(-4)) === 20;

/*
 * 글을 다듬어 달라거나 일반 독자가 읽을 글을 써 달라는 요청의 답변에는 부탁받은 글과 Claude의 작업 보고가 섞여 있습니다. 부탁받은 글의 동사는 치환하지 않으므로 작업 보고에 쓴 동사인지 가립니다.
 * 같은 문장에서 동사 앞에 인용한 표현이 있고 그 바로 뒤에 조사가 붙어 있으면 작업 보고로 봅니다. 글을 다듬어 달라는 요청에서는 `고쳤습니다`처럼 한 일이나 할 일을 알리며 끝낸 문장도 작업 보고로 봅니다. 다만, 일반 독자가 읽을 글을 부탁한 요청이면 인용한 표현이 있는 문장만 작업 보고로 봅니다.
 * 코드 블록과 인용문에 든 말, 사용자가 요청에 쓴 말은 부탁받은 글로 봅니다.
 * `quotedOnly`가 true이면 인용한 표현이 있는 문장만 작업 보고로 봅니다. 과거형은 부탁받은 글에도 자주 나오므로 이 값을 true로 넘깁니다.
 */
function inReport({ index, from }, { text, masked, prose, request, rules, quotedOnly }) {
  const end = index + from.length;
  if (prose.slice(index, end).trim().length === 0 || /^\s*>/u.test(text.slice(text.lastIndexOf('\n', index) + 1, index))) return false;
  const rest = /^[가-힣]*/u.exec(text.slice(end))[0];
  const word = (/[가-힣]+$/u.exec(text.slice(Math.max(0, end - 40), end))?.[0] ?? '') + rest;
  if ((request.match(/[가-힣]+/gu) ?? []).includes(word)) return false;
  const start = index - masked.slice(0, index).split(/[.!?](?=\s)|\n/u).at(-1).length;
  if (QUOTED_WORD.test(text.slice(start, index))) return true;
  return !quotedOnly && tellsDeed(word) && /^\s*(?:[.!]|$)/u.test(text.slice(end + rest.length)) && !mentions(request, rules.generalReaderRequests);
}

/* 문장이 끝나는 자리입니다. 줄을 바꿔 이어 쓴 문장은 나누지 않고 빈 줄, 목록 항목, 표 칸에서는 나눕니다. */
const SENTENCE_END = /[.!?](?=[\s)\]*_"'”’]|$)|\||\n(?=[ \t]*(?:\n|[-*+•#>]|\d+[.)][ \t]))/u;

/* 문장이 합니다체인지 볼 때 과거형 뒤에서 확인할 글자 수입니다. */
const SENTENCE_CHARS = 300;

/* `합니다`, `합니까`, `하십시오`처럼 합니다체 어미가 든 글인지 봅니다. `아니다`와 `그러니까`는 `니다`와 `니까` 앞에 `ㅂ` 받침이 없으므로 합니다체 어미로 보지 않습니다. */
const isFormal = (text) => [...text.matchAll(/([가-힣])(?:니다만?|니까)(?![가-힣])|시오(?![가-힣])/gu)].some(([, before]) => before === undefined || finalOf(before) === 17);

/* 과거형 뒤에 이어지면 변경하지 않을 글자입니다. `했어`, `했죠`, `했는데요` 같은 해요체와 해체, `했었습니다`처럼 과거를 두 번 쓴 꼴입니다. */
const NOT_FORMAL_PAST = /^(?:었|어$|죠$)|요$/u;

/* `past-tense-forms`에 적은 과거형을 합니다체 문장에서 찾습니다. 대신 쓸 말을 비운 항목은 변경하지 않습니다. 한 자리에 여러 항목이 맞으면 가장 긴 항목을 고릅니다. */
function pastTenseHits(masked, table) {
  if (table.size === 0) return [];
  const forms = [...table.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  return [...masked.matchAll(new RegExp(forms, 'gu'))].flatMap(({ 0: from, index }) => {
    const to = table.get(from);
    const after = masked.slice(index + from.length, index + from.length + SENTENCE_CHARS);
    if (to.length === 0 || NOT_FORMAL_PAST.test(/^[가-힣]*/u.exec(after)[0]) || !isFormal(after.split(SENTENCE_END, 1)[0])) return [];
    return [{ from, to, index, label: [from, to] }];
  });
}

/* 대신 쓸 영어 낱말이 문장 첫머리에 오면 첫 글자를 대문자로 씁니다. */
const shownAt = (text, index, word, rules) => (/^[a-z]/u.test(word) && Array.isArray(rules.lowercaseStartExempt) && isSentenceStart(text, index, { strict: true }) ? word[0].toUpperCase() + word.slice(1) : word);

/* `past-tense` 규칙을 사용하지 않는 프로젝트에서는 치환한 말의 과거형도 `수정했`처럼 줄여 Claude가 직접 쓴 과거형과 맞춥니다. */
const contracted = (word) => word.replace(/하였$/u, '했').replace(/되었$/u, '됐');

/* 규칙 하나가 바꿀 자리를 모두 찾습니다. `label`은 무엇을 바꿨는지 알릴 때 쓰는 표의 항목입니다. */
function hitsOf(rule, text, masked, rules, target, options) {
  if (REPORT_RULES.includes(rule)) {
    const past = rule === 'past-tense';
    const full = (options.tables ?? rules.autoReplaceRules ?? []).includes('past-tense');
    const hits = past ? pastTenseHits(masked, rules.pastTenseForms ?? new Map())
      : workExpressionHits(text, masked, rules).map((hit) => ({ ...hit, to: shownAt(text, hit.index, full ? hit.to : contracted(hit.to), rules) }));
    if (options.reportsOnly !== true || hits.length === 0) return hits;
    const context = { text, masked, prose: stripFences(text), request: (options.request ?? '').normalize('NFC'), rules, quotedOnly: past };
    return hits.filter((hit) => inReport(hit, context));
  }
  if (rule === 'colon') {
    /* 줄 끝의 콜론만 바꿉니다. 문장 뒤의 콜론은 마침표로 바꾸고 이름표 뒤의 콜론은 지웁니다. */
    return findColons(masked, rules, { raw: text, target, labels: labelsIn(options.request, rules) }).filter(({ atEnd }) => atEnd)
      .map(({ index, sentence }) => ({ from: text[index], to: sentence ? '.' : '', index, label: [':', sentence ? '.' : ''] }));
  }
  if (rule === 'closing-adverb') {
    /* 규칙 문서에서 대신 쓸 말을 비운 부사만 삭제합니다. 뒤에 붙은 쉼표와 공백도 함께 삭제합니다. 문장 첫머리에서 삭제하면 이어지는 영어 낱말의 첫 글자를 대문자로 변경합니다. */
    return findClosingAdverbs(masked, rules).filter(({ right }) => right.length === 0).map(({ word, index }) => {
      const from = word + /^,?[ \t]*/u.exec(text.slice(index + word.length))[0];
      const next = text[index + from.length] ?? '';
      const shown = shownAt(text, index, next, rules);
      return { from: shown === next ? from : from + next, to: shown === next ? '' : shown, index, label: [word, ''] };
    });
  }
  const table = rules[REPLACE_TABLES[rule]] ?? new Map();
  if (table.size === 0) return [];
  if (rule === 'transliteration') {
    const hits = findTableWords(masked, [{ map: table, rule }], rules.termExempt ?? []).filter(({ right }) => right.length > 0);
    if (hits.length === 0 || (target === 'chat' && !isDevText(`${options.context ?? ''}${text}`, hits, rules))) return [];
    return hits.map(({ form, right, index }) => {
      const word = firstChoice(right);
      const shown = shownAt(text, index, word, rules);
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

/* 바꿀 자리를 앞에서부터 찾아 돌려주며, 한 자리에 여러 항목이 맞으면 가장 긴 항목을 고릅니다. `options.tables`를 지정하면 그 규칙의 표만 사용하고, 지정하지 않으면 `auto-replace-rules`에 적은 규칙의 표를 사용합니다. `options.keep`에는 `wordsIn`이 요청에서 모은 낱말을 넘기며, 이 낱말은 찾지 않습니다. `options.before`는 편집하기 전의 글이고 이 글에 이미 있던 줄은 변경하지 않습니다. `options.skip`이 true를 돌려주는 낱말도 찾지 않습니다. `options.context`는 같은 답변의 앞부분이며 개발 글인지 판단할 때만 봅니다. `options.reportsOnly`가 true이면 실무 표현과 과거형을 Claude의 작업 보고에서만 찾습니다. */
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

/* 사용자가 글을 다듬어 달라고 하거나 일반 독자가 읽을 글을 부탁한 요청인지 봅니다. 다듬은 글에는 사용자가 쓴 표기가 들어 있고, 일반 독자가 읽을 글에는 IT 용어를 영어로 쓰지 않습니다. 그래서 이런 요청의 답변에서는 음차와 콜론을 바꾸지 않고, 실무 표현과 과거형은 Claude의 작업 보고에서만 치환합니다. */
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
  return `Hook이 ${where}의 표현을 규칙 문서에 정한 대로 변경했습니다(${list}). 도구는 변경한 글로 실행됩니다.`;
}
