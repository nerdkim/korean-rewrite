/* `고치다=수정하다`처럼 기본형으로 적은 동사 쌍으로 활용형을 만들고, 글에서 그 활용형이 나온 곳을 찾습니다. 대신 쓸 동사는 `하다`나 `되다`로 끝나야 합니다. */

const FIRST = 0xac00;
const FINALS = { n: 4, l: 8, lm: 10, m: 16, b: 17, ss: 20 };

const syllable = (ch) => {
  const code = (ch ?? ' ').charCodeAt(0) - FIRST;
  return code >= 0 && code <= 11171 ? { initial: Math.floor(code / 588), vowel: Math.floor((code % 588) / 28), final: code % 28 } : null;
};
const compose = ({ initial, vowel, final }) => String.fromCharCode(FIRST + initial * 588 + vowel * 28 + final);
const withLast = (stem, change) => stem.slice(0, -1) + compose({ ...syllable(stem.at(-1)), ...change });

/* 어미 `-아`나 `-어`가 붙어 줄어든 모음입니다. `보다`는 `봐`가 되고 `가다`, `보내다`처럼 모음이 그대로인 동사도 있습니다. */
const CONTRACTED = { 8: 9, 13: 14, 18: 4, 20: 6, 0: 0, 1: 1, 4: 4, 5: 5, 6: 6 };

/* 활용형 뒤에 이어질 수 있는 글자입니다. */
const AFTER = {
  open: /^(?:고|며|면|지|는|느|기|려|도록|자|니|겠|거나|거든|던|든|시|십|셨|셔|세|신|실|므로|게|곤|다|더|네|냐|나|되|라|러|오|죠)[가-힣]*$/u,
  closed: /^(?:고|지|는|느|기|도록|자|니|겠|거나|거든|던|든|게|곤|다|더|네|냐|나|되|죠)[가-힣]*$/u,
  rieul: /^(?:고|며|면|지|기|려|도록|자|겠|거나|거든|던|든|므로|게|곤|다|더|되|러|죠)[가-힣]*$/u,
  dropped: /^(?:는|느|니|시|십|셨|셔|세|신|실|네|냐|나|오)[가-힣]*$/u,
  linked: /^(?:며|면|려|니|므로|시|십|셨|셔|세|신|실|라|러|나)[가-힣]*$/u,
  plain: /^(?:다|단|답|대)[가-힣]*$/u,
  single: /^(?:고|며|면|거나|겠|던|도록|므로)[가-힣]*$/u,
  n: /^(?:들|(?:다|데|지|가|걸|만)[가-힣]*)?$/u,
  l: /^(?:수록|(?:지|까|게|래|걸|만)[가-힣]*)?$/u,
  b: /^(?:니다|니까|시다)[가-힣]*$/u,
  eo: /^(?:서|야|야만|도|라|요|(?:주|줘|준|줄|줍|줬|보|본|볼|봅|봐|봤|두|둔|둘|둡|둬|뒀|놓|놨|버리|버린|버릴|버립|버려|버렸|달라|드리|드린|드릴|드립|드려|드렸)[가-힣]*)?$/u,
  ss: /^(?:습|다|던|고|으|지|는|어|을|거|네|냐|나|더|음|기)[가-힣]*$/u,
  noun: /^(?:이|가|을|를|은|는|의|에|도|만|과|와|으로|로|까지|부터|입니다|이며|이고|이나)?$/u,
};

/* 다음 어절이 `않다`인지 봅니다. */
const NEXT_IS_NOT = /^\s+않/u;

const TARGETS = {
  하다: { stem: '하', n: '한', l: '할', b: '합', eo: '해', ss: '했', long: '하여' },
  되다: { stem: '되', n: '된', l: '될', b: '됩', eo: '되어', ss: '됐', long: '되어' },
};

const longestFirst = (forms) => forms.sort((a, b) => b[0].length - a[0].length);

/* `[활용형, 대신 쓸 말, 뒤에 이어질 글자, 다음 어절]` 목록입니다. 다음 어절은 정해진 활용형에만 있습니다. */
export function verbForms(from, to) {
  const stem = from.endsWith('다') ? from.slice(0, -1) : '';
  const last = syllable(stem.at(-1));
  const target = TARGETS[to.slice(-2)];
  if (last === null || target === undefined) return [];
  const noun = to.slice(0, -2);
  const bright = last.vowel === 0 || last.vowel === 8;
  const form = (text, key, rest) => [text, noun + target[key], rest];
  if (last.final === FINALS.l && stem.length === 1) {
    /* `늘다`, `줄다`처럼 어간이 한 글자이고 `ㄹ` 받침이 있으면 `는`, `늘`, `줄`, `준`, `줄게`처럼 다른 낱말과 형태가 같은 활용형이 많습니다. 그래서 헷갈리지 않는 활용형만 찾습니다. */
    return longestFirst([
      form(stem, 'stem', AFTER.single),
      /* `줄지`는 `확인해 줄지`에 쓴 `주다`의 활용형과 형태가 같으므로 `줄지 않다`로 쓸 때만 찾습니다. */
      [`${stem}지`, `${noun}${target.stem}지`, /^(?:는|도)?$/u, NEXT_IS_NOT],
      form(stem + (bright ? '아' : '어'), 'eo', AFTER.eo),
      form(stem + (bright ? '았' : '었'), 'ss', AFTER.ss),
    ]);
  }
  if (last.final === FINALS.l) {
    /* `만들다`가 `만드는`, `만듭니다`로 활용하는 것처럼 `ㄹ` 받침이 빠지는 활용형입니다. */
    return longestFirst([
      form(stem, 'stem', AFTER.rieul),
      form(withLast(stem, { final: 0 }), 'stem', AFTER.dropped),
      form(withLast(stem, { final: FINALS.n }), 'n', AFTER.n),
      form(stem, 'l', AFTER.l),
      form(withLast(stem, { final: FINALS.b }), 'b', AFTER.b),
      [withLast(stem, { final: FINALS.lm }), noun, AFTER.noun],
      form(stem + (bright ? '아' : '어'), 'eo', AFTER.eo),
      form(stem + (bright ? '았' : '었'), 'ss', AFTER.ss),
    ]);
  }
  if (last.final !== 0) {
    return longestFirst([
      form(stem, 'stem', AFTER.closed),
      /* `하다`와 `되다`는 어간에 받침이 없으므로 `-는다`가 아니라 `-ㄴ다`를 붙입니다. 그래서 `막는다`는 `차단한다`로 치환합니다. */
      form(`${stem}는`, 'n', AFTER.plain),
      form(`${stem}으`, 'stem', AFTER.linked),
      form(`${stem}은`, 'n', AFTER.n),
      form(`${stem}을`, 'l', AFTER.l),
      form(`${stem}습`, 'b', AFTER.b),
      [`${stem}음`, noun, AFTER.noun],
      form(stem + (bright ? '아' : '어'), 'eo', AFTER.eo),
      form(stem + (bright ? '았' : '었'), 'ss', AFTER.ss),
    ]);
  }
  const forms = [
    form(stem, 'stem', AFTER.open),
    form(withLast(stem, { final: FINALS.n }), 'n', AFTER.n),
    form(withLast(stem, { final: FINALS.l }), 'l', AFTER.l),
    form(withLast(stem, { final: FINALS.b }), 'b', AFTER.b),
    [withLast(stem, { final: FINALS.m }), noun, AFTER.noun],
  ];
  const before = syllable(stem.at(-2));
  if (stem.endsWith('르') && before?.final === 0) {
    /* `고르다`가 `골라`로 활용하는 것처럼 `르` 앞 글자에 `ㄹ` 받침을 붙이고 `라`나 `러`를 이어 씁니다. */
    const head = stem.slice(0, -2) + compose({ ...before, final: FINALS.l });
    const light = before.vowel === 0 || before.vowel === 8;
    forms.push(form(head + (light ? '라' : '러'), 'eo', AFTER.eo), form(head + (light ? '랐' : '렀'), 'ss', AFTER.ss));
    return longestFirst(forms);
  }
  if (stem.endsWith('하')) {
    forms.push(form(`${stem.slice(0, -1)}해`, 'eo', AFTER.eo), form(`${stem.slice(0, -1)}했`, 'ss', AFTER.ss), form(`${stem}여`, 'long', AFTER.eo), form(`${stem}였`, 'ss', AFTER.ss));
    return longestFirst(forms);
  }
  const vowel = CONTRACTED[last.vowel];
  if (vowel !== undefined) {
    forms.push(form(withLast(stem, { vowel }), 'eo', AFTER.eo), form(withLast(stem, { vowel, final: FINALS.ss }), 'ss', AFTER.ss));
  }
  forms.push(form(stem + (bright ? '아' : '어'), 'long', AFTER.eo), form(stem + (bright ? '았' : '었'), 'ss', AFTER.ss));
  return longestFirst(forms);
}

const cache = new Map();
const formsFor = (from, to) => {
  const key = `${from}=${to}`;
  if (!cache.has(key)) cache.set(key, verbForms(from, to));
  return cache.get(key);
};

/* 표에 적은 동사가 나온 자리입니다. `exempt`에 적은 구절 안에서 시작한 동사는 뺍니다. */
export function findVerbs(text, table, exempt = []) {
  const forms = longestFirst([...(table ?? [])].flatMap(([from, to]) => formsFor(from, to).map(([form, right, rest, next]) => [form, right, rest, from, next])));
  if (forms.length === 0) return [];
  const spans = exempt.filter((phrase) => phrase.length > 0).flatMap((phrase) => {
    const found = [];
    for (let at = text.indexOf(phrase); at !== -1; at = text.indexOf(phrase, at + 1)) found.push([at, at + phrase.length]);
    return found;
  });
  const hits = [];
  for (const { 0: word, index } of text.matchAll(/(?<![가-힣])[가-힣]+/gu)) {
    const found = forms.find(([form, , rest, , next]) => word.startsWith(form) && rest.test(word.slice(form.length)) && (next === undefined || next.test(text.slice(index + word.length))));
    if (found === undefined || spans.some(([start, end]) => start <= index && index < end)) continue;
    hits.push({ key: found[3], from: found[0], to: found[1], index, word });
  }
  return hits;
}
