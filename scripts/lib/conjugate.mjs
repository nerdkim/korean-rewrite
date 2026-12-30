/*
 * `고치다=수정하다`처럼 기본형으로 적은 쌍으로 활용형을 만들고, 글에서 그 활용형이 나온 곳을 찾습니다. 대신 쓸 말은 `하다`, `되다`, `지다`로 끝나야 합니다.
 * 대신 쓸 말이 형용사이면 `흐리다=불명확하다(형용사)`처럼 뒤에 `(형용사)`를 붙입니다. `그대로 두다=유지하다`처럼 동사 앞에 다른 말을 붙여 적을 수도 있습니다.
 */
import { escapeRe } from './text.mjs';

const FIRST = 0xac00;
const FINALS = { n: 4, l: 8, lm: 10, m: 16, b: 17, ss: 20 };

const syllable = (ch) => {
  const code = (ch ?? ' ').charCodeAt(0) - FIRST;
  return code >= 0 && code <= 11171 ? { initial: Math.floor(code / 588), vowel: Math.floor((code % 588) / 28), final: code % 28 } : null;
};
const compose = ({ initial, vowel, final }) => String.fromCharCode(FIRST + initial * 588 + vowel * 28 + final);
const withLast = (stem, change) => stem.slice(0, -1) + compose({ ...syllable(stem.at(-1)), ...change });

/* 어미 `-아`나 `-어`가 붙어 줄어든 모음입니다. `보다`는 `봐`가, `되다`는 `돼`가 되고 `가다`, `보내다`처럼 모음이 그대로인 동사도 있습니다. */
const CONTRACTED = { 8: 9, 11: 10, 13: 14, 18: 4, 20: 6, 0: 0, 1: 1, 4: 4, 5: 5, 6: 6 };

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
  eo: /^(?:서(?:는|도|만)?|야|야만|도|라|요|(?:주|줘|준|줄|줍|줬|보|본|볼|봅|봐|봤|두|둔|둘|둡|둬|뒀|놓|놨|버리|버린|버릴|버립|버려|버렸|달라|드리|드린|드릴|드립|드려|드렸)[가-힣]*)?$/u,
  ss: /^(?:습|다|던|고|으|지|는|어|을|거|네|냐|나|더|음|기)[가-힣]*$/u,
  noun: /^(?:이|가|을|를|은|는|의|에|도|만|과|와|으로|로|까지|부터|입니다|이며|이고|이나)?$/u,
};

/* 명사를 꾸미는 활용형을 찾을 동사의 어간입니다. `정보는`, `재고를`처럼 조사가 붙은 명사와 활용형이 같아지는 동사는 적지 않습니다. `만들다`는 `만드는`, `만든`으로 활용하므로 `만드`로 적습니다. */
const MODIFIER_STEMS = [
  '보내 나오 들어오 가져오 불러오 들어가 보이 생기 걸리 나타나 늘어나 일어나 벗어나 드러나 끝나 만드 줄어드 가리키 시키 쓰 바꾸 바뀌 고치 지우 옮기 남기 넘기 맡기 맞추 갖추 멈추 다루',
  '적히 마치 거치 밝히 붙이 늘리 줄이 올리 내리 알리 열리 모이 모으 빌리 채우 비우 세우 이루 미치 이어지 달라지 높아지 낮아지 많아지 길어지 늦어지 떨어지 없어지 사라지 커지 일으키 지키 겪 맺 잃 받 맡 찾 얻 넣 놓 읽 않 있 없',
].join(' ').split(' ');

/* `보내는`, `보낸`, `보낼`과 `받는`, `받은`, `받을`처럼 명사를 꾸미는 활용형입니다. */
const modifierForms = (stem) => [`${stem}는`, ...(syllable(stem.at(-1)).final === 0 ? [withLast(stem, { final: FINALS.n }), withLast(stem, { final: FINALS.l })] : [`${stem}은`, `${stem}을`])];

/* 뒤에 오는 명사를 꾸미는 동사와 형용사의 활용형입니다. `목적은`, `의료진`처럼 끝 글자만 같은 말은 찾지 않습니다. */
const MODIFIER = new RegExp(`(?:하는|되는|[높낮많]은|${MODIFIER_STEMS.flatMap(modifierForms).join('|')})$|^[남적]은$|[가-힣](?:된|될|할|던|한)$|[가-힣](?<![추사촉증부승매직지후선전행정돌약포개급료영구원재발수필연작])진$`, 'u');

/* `제한`, `권한`, `역할`처럼 끝 글자만 같은 명사, `대한`, `위한`처럼 조사와 비슷하게 쓰는 말, `주된`, `오래된`처럼 굳어진 말입니다. */
const NOT_MODIFIER = /^(?:제한|권한|기한|무한|최소한|최대한|또한|한한|북한|남한|상한|하한|시한|극한|주한|방한|역할|분할|관할|대한|관한|위한|통한|의한|인한|비롯한|포함한|제외한|주된|오래된|잘못된|귀하는|부하는|지하는|이하는)$/u;

/* `접근권한`, `유통기한`처럼 붙여 쓴 합성어입니다. `이야기한`, `자동결제한`, `재구분할`처럼 끝 글자가 같은 활용형은 제외합니다. */
const COMPOUND_NOUN = /[가-힣A-Za-z0-9]{2}(?:권한|(?<!이야)기한|역할|(?<![결삭해공면통배규억강복전자])제한|(?<![구배처충양세안])분할)$/u;

/* 어절이 뒤에 오는 명사를 꾸미는 활용형인지 봅니다. */
export const isModifier = (word) => MODIFIER.test(word) && !NOT_MODIFIER.test(word) && !COMPOUND_NOUN.test(word);

/* 요청이나 인사를 끝맺는 말입니다. 명사형으로 변경하면 뜻이 달라지므로 변경하지 않습니다. */
const REQUEST_ENDING = /(?:바랍|드립|부탁합|부탁해|감사합|감사해|고맙습|고마워|죄송합|죄송해|미안합|미안해)/u;

/* 어미 앞에서 `ㄹ` 받침이 사라진 어간의 명사형입니다. `만듭니다`는 `만듦`으로 씁니다. */
const RIEUL_NOUNS = { 듭: '듦', 엽: '엶', 풉: '풂', 겁: '걺', 답: '닮', 압: '앎', 돕: '돎', 팝: '팖', 늡: '늚', 깁: '긺', 멉: '멂', 밉: '밂' };

/* 받침이 달라지는 어간의 명사형입니다. `짓습니다`는 `지음`으로 씁니다. */
const IRREGULAR_NOUNS = { 짓: '지음', 잇: '이음', 낫: '나음', 붓: '부음', 긋: '그음', 듣: '들음', 걷: '걸음', 싣: '실음', 닫: '닫음' };

/* 받침 `ㅂ`이 그대로 남는 어간입니다. 나머지는 `어렵습니다`를 `어려움`으로 쓰는 것처럼 받침이 사라집니다. */
const REGULAR_B = '좁잡뽑씹접집입꼽업';

/* `[끝부분, 명사형]` 목록입니다. 앞에 적은 항목부터 확인합니다. */
const NOUN_ENDINGS = [
  [/(?:하겠습니다|하겠어요|할게요)$/u, '할 예정임'],
  [/(?:되겠습니다|되겠어요)$/u, '될 예정임'],
  [/(?:하였습니다|했습니다|합니다|하였어요|했어요|해요|하였음|했음)$/u, '함'],
  [/(?:되었습니다|됐습니다|됩니다|되었어요|됐어요|되어요|돼요|되었음|됐음)$/u, '됨'],
  [/(?:아니에요|아니예요|아닙니다)$/u, '아님'],
  [/(?:입니다|이에요|예요)$/u, '임'],
];

/*
 * 합니다체나 해요체로 끝난 어절을 명사형으로 변경합니다. `수정하였습니다`는 `수정함`으로, `남았습니다`는 `남았음`으로 변경합니다.
 * 변경할 끝부분(`from`)과 대신 쓸 말(`to`)을 돌려줍니다. 명사형으로 변경할 수 없는 어절이면 null입니다.
 */
export function nominalForm(word) {
  if (REQUEST_ENDING.test(word)) return null;
  for (const [ending, to] of NOUN_ENDINGS) {
    const m = ending.exec(word);
    if (m !== null) return { from: m[0], to };
  }
  const stem = /^(.*[가-힣])(?:습니다|[아어]요)$/u.exec(word)?.[1];
  if (stem !== undefined) {
    const last = stem.at(-1);
    const { final } = syllable(last);
    const from = word.slice(stem.length - 1);
    if (final === 0 || '그렇이렇저렇어떻'.includes(stem.slice(-2))) return null;
    if (IRREGULAR_NOUNS[last] !== undefined) return { from, to: IRREGULAR_NOUNS[last] };
    if (final === FINALS.l) return { from, to: withLast(last, { final: FINALS.lm }) };
    if (final === FINALS.b && !REGULAR_B.includes(last)) return { from, to: `${withLast(last, { final: 0 })}움` };
    return { from: from.slice(1), to: '음' };
  }
  const plain = /([가-힣])니다$/u.exec(word)?.[1];
  if (plain === undefined || syllable(plain).final !== FINALS.b) return null;
  return { from: `${plain}니다`, to: RIEUL_NOUNS[plain] ?? withLast(plain, { final: FINALS.m }) };
}

/* 다음 어절이 `않다`인지 봅니다. */
const NEXT_IS_NOT = /^\s+않/u;

/* 다음 어절이 `주다`인지 봅니다. */
const NEXT_IS_GIVE = /^\s+(?:주|줘|준|줄|줍|줬)/u;

/* 해요체와 해체 어미입니다. `고쳤어요`처럼 과거형 뒤에 붙습니다. */
const CASUAL_ENDING = /^(?:어|(?:는|어|을|거|네|나|더|지)[가-힣]*요)$/u;

/* 문장이 `요`로 끝나지 않는지 봅니다. */
const SENTENCE_IS_FORMAL = /^(?!(?:(?![.!?](?:\s|$))[^\n])*요(?:[.!?](?:\s|$)|[ \t]*(?:\n|$)))/u;

/* 과거형은 `수정하였습니다`처럼 줄이지 않은 꼴로 변경합니다. `ss`가 그 꼴입니다. 다만, `지다`로 끝나는 말과 해요체 문장에서는 `불명확해졌습니다`, `수정했어요`처럼 줄인 꼴로 변경합니다. 해요체 문장에 쓰는 꼴이 `casual`입니다. `past-tense` 규칙을 사용하지 않는 프로젝트에서는 `replace.mjs`가 `ss`를 `수정했`처럼 줄입니다. */
const TARGETS = {
  하다: { stem: '하', n: '한', l: '할', b: '합', eo: '해', ss: '하였', casual: '했', long: '하여' },
  되다: { stem: '되', n: '된', l: '될', b: '됩', eo: '되어', ss: '되었', casual: '됐', long: '되어' },
  지다: { stem: '지', n: '진', l: '질', b: '집', eo: '져', ss: '졌', casual: '졌', long: '져' },
};

const longestFirst = (forms) => forms.sort((a, b) => b[0].length - a[0].length);

const ADJECTIVE = '(형용사)';

/* 대신 쓸 말에서 품사 표시를 뺀 글자입니다. */
export const targetWord = (to) => (to.endsWith(ADJECTIVE) ? to.slice(0, -ADJECTIVE.length).trim() : to);

/* `[활용형, 대신 쓸 말, 뒤에 이어질 글자, 다음 어절]` 목록입니다. 다음 어절은 정해진 활용형에만 있습니다. */
export function verbForms(from, to) {
  const stem = from.endsWith('다') ? from.slice(0, -1) : '';
  const last = syllable(stem.at(-1));
  const word = targetWord(to);
  const target = TARGETS[word.slice(-2)];
  if (last === null || target === undefined) return [];
  const noun = word.slice(0, -2);
  const forms = formsOf(stem, last, noun, target);
  const casual = forms.filter(([, , rest]) => rest === AFTER.ss).map(([form]) => [form, noun + target.casual, CASUAL_ENDING]);
  /* `고쳐서`는 `수정해서`가 아니라 `수정하여`로 씁니다. `고쳐서는`처럼 조사가 붙은 꼴과 해요체로 끝나는 문장에서는 `수정해서`로 씁니다. */
  const joined = forms.filter(([, right, rest]) => rest === AFTER.eo && right === noun + target.eo).map(([form]) => [`${form}서`, noun + target.long, /^$/u, SENTENCE_IS_FORMAL]);
  return longestFirst([...casual, ...forms, ...joined, ...(word === to ? [] : adjectiveForms(stem, last, noun))]);
}

/* 형용사는 `-는`과 `-ㄴ다`로 활용하지 않습니다. 그래서 대신 쓸 말이 형용사이면 `흐리는`은 `불명확한`으로, `흐린다`는 `불명확하다`로 치환합니다. */
function adjectiveForms(stem, last, noun) {
  const dropped = last.final === FINALS.l ? withLast(stem, { final: 0 }) : stem;
  const plain = last.final === 0 || last.final === FINALS.l ? `${withLast(stem, { final: FINALS.n })}다` : `${stem}는다`;
  return [[`${dropped}는`, `${noun}한`, AFTER.n], [plain, `${noun}하다`, /^[가-힣]*$/u]];
}

/* 활용형을 받침에 따라 나눠 만듭니다. */
function formsOf(stem, last, noun, target) {
  const bright = last.vowel === 0 || last.vowel === 8;
  const form = (text, key, rest) => [text, noun + target[key], rest];
  if (last.final === FINALS.l && stem.length === 1) {
    /* `늘다`, `줄다`처럼 어간이 한 글자이고 `ㄹ` 받침이 있으면 `는`, `늘`, `줄`, `준`, `줄게`처럼 다른 낱말과 형태가 같은 활용형이 많습니다. 그래서 헷갈리지 않는 활용형만 찾습니다. */
    return [
      form(stem, 'stem', AFTER.single),
      /* `줄지`는 `확인해 줄지`에 쓴 `주다`의 활용형과 형태가 같으므로 `줄지 않다`로 쓸 때만 찾습니다. */
      [`${stem}지`, `${noun}${target.stem}지`, /^(?:는|도)?$/u, NEXT_IS_NOT],
      form(stem + (bright ? '아' : '어'), 'eo', AFTER.eo),
      form(stem + (bright ? '았' : '었'), 'ss', AFTER.ss),
    ];
  }
  if (last.final === FINALS.l) {
    /* `만들다`가 `만드는`, `만듭니다`로 활용하는 것처럼 `ㄹ` 받침이 빠지는 활용형입니다. */
    return [
      form(stem, 'stem', AFTER.rieul),
      form(withLast(stem, { final: 0 }), 'stem', AFTER.dropped),
      form(withLast(stem, { final: FINALS.n }), 'n', AFTER.n),
      form(stem, 'l', AFTER.l),
      form(withLast(stem, { final: FINALS.b }), 'b', AFTER.b),
      [withLast(stem, { final: FINALS.lm }), noun, AFTER.noun],
      form(stem + (bright ? '아' : '어'), 'eo', AFTER.eo),
      form(stem + (bright ? '았' : '었'), 'ss', AFTER.ss),
    ];
  }
  if (last.final !== 0) {
    return [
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
    ];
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
    return forms;
  }
  /* 줄이지 않은 `바꾸어`는 `변경하여`로 씁니다. 다만, `바꾸어야`처럼 뒤에 다른 말이 붙거나 `바꾸어 주다`로 이어지면 `변경해야`, `변경해 주다`로 씁니다. */
  const uncontracted = (text) => [[...form(text, 'eo', /^$/u), NEXT_IS_GIVE], form(text, 'long', /^$/u), form(text, 'eo', AFTER.eo)];
  if (stem.endsWith('하')) {
    forms.push(form(`${stem.slice(0, -1)}해`, 'eo', AFTER.eo), form(`${stem.slice(0, -1)}했`, 'ss', AFTER.ss), ...uncontracted(`${stem}여`), form(`${stem}였`, 'ss', AFTER.ss));
    return forms;
  }
  const vowel = CONTRACTED[last.vowel];
  if (vowel !== undefined) {
    forms.push(form(withLast(stem, { vowel }), 'eo', AFTER.eo), form(withLast(stem, { vowel, final: FINALS.ss }), 'ss', AFTER.ss));
  }
  forms.push(...uncontracted(stem + (bright ? '아' : '어')), form(stem + (bright ? '았' : '었'), 'ss', AFTER.ss));
  return forms;
}

/* 정규 표현식 pattern에서 맨 앞의 `^`와 맨 뒤의 `$`를 뺍니다. 다른 정규 표현식 안에 넣을 때 씁니다. */
const inner = ({ source }) => source.replace(/^\^/u, '').replace(/\$$/u, '');

/* `벼려진`의 `진`, `녹여낸`의 `낸`, `쌓아온`의 `온`처럼 `-아`나 `-어` 뒤에 붙여 쓴 보조 동사입니다. 치환할 때는 이런 말을 변경하지 않지만 찾기만 할 때는 같은 동사로 봅니다. */
const JOINED = '(?:지|진|질|집|져|졌|내|낸|낼|냅|냈|나가|나간|나갈|나갑|나갔|오|온|올|옵|왔|가|간|갈|갑|갔)[가-힣]*';
const restOf = (rest) => (rest === AFTER.eo ? `(?:${JOINED}|${inner(rest)})` : inner(rest));

/*
 * 기본형으로 적은 동사의 모든 활용형에 공통으로 들어 있는 앞부분을 돌려줍니다. 글에 이 앞부분이 없으면 정규 표현식으로 찾지 않아도 됩니다.
 * 활용하면 어간의 끝 글자가 달라질 수 있으므로 그 글자를 뺍니다. `서두르다`가 `서둘러`로 활용하는 것처럼 `르`로 끝나는 어간은 그 앞 글자도 달라지므로 두 글자를 뺍니다. `버팀목이 되다`처럼 동사 앞에 다른 말을 붙였으면 그 말의 첫 어절을 돌려줍니다.
 * 공통으로 들어 있는 글자가 없으면 빈 문자열을, `다`로 끝나지 않는 말이면 null을 돌려줍니다.
 */
export function verbHead(base) {
  const words = base.trim().split(/\s+/u);
  const verb = words.at(-1);
  const stem = verb.endsWith('다') ? verb.slice(0, -1) : '';
  if (syllable(stem.at(-1)) === null) return null;
  return words.length > 1 ? words[0] : stem.slice(0, stem.endsWith('르') ? -2 : -1);
}

/*
 * 기본형으로 적은 동사의 활용형을 찾는 정규 표현식 pattern을 돌려줍니다. `버팀목이 되다`처럼 동사 앞에 다른 말을 붙여 적을 수도 있습니다.
 * 활용형 뒤에 이어진 어미는 확인만 하고 찾은 글자에 넣지 않습니다. `다`로 끝나지 않는 말이면 null을 돌려줍니다.
 * 받침이 `ㅂ`, `ㅅ`, `ㄷ`인 불규칙 동사와 `으`가 빠지는 동사 가운데 `따르다`, `치르다`, `잠그다` 등은 `도와`, `따라`처럼 어간이 달라지는 활용형을 찾지 못합니다. `갈다`처럼 어간이 한 글자이고 `ㄹ` 받침이 있는 동사를 앞말 없이 적으면 `가는`, `갑니다`처럼 다른 낱말과 형태가 같은 활용형은 찾지 않습니다.
 */
export function verbSource(base) {
  if (verbHead(base) === null) return null;
  const words = base.trim().split(/\s+/u);
  const verb = words.at(-1);
  const stem = verb.slice(0, -1);
  const last = syllable(stem.at(-1));
  const lead = words.slice(0, -1).map((word) => `${escapeRe(word)}[ \\t]+`).join('');
  /* `품이 들다`처럼 앞에 붙인 말이 있으면 다른 낱말과 헷갈리지 않으므로 모든 활용형을 찾습니다. `formsOf`는 어간이 한 글자이고 `ㄹ` 받침이 있으면 일부 활용형만 만듭니다. 그래서 어간 앞에 `가`를 붙여 활용형을 만든 뒤 그 글자를 뺍니다. */
  const all = lead.length > 0 ? formsOf(`가${stem}`, last, '', TARGETS.하다).map(([form, ...rest]) => [form.slice(1), ...rest]) : formsOf(stem, last, '', TARGETS.하다);
  const forms = longestFirst(all.filter(([, , , next]) => next === undefined || next === NEXT_IS_NOT));
  return `${lead}(?:${forms.map(([form, , rest, next]) => `${form}(?=${restOf(rest)}(?![가-힣])${next === undefined ? '' : inner(next)})`).join('|')}|${verb}(?![가-힣]))`;
}

const cache = new Map();
const formsFor = (from, to) => {
  const key = `${from}=${to}`;
  if (!cache.has(key)) {
    const words = from.split(/\s+/u);
    const lead = words.length > 1 ? new RegExp(`(?<![가-힣])${words.slice(0, -1).map(escapeRe).join('[ \\t]+')}[ \\t]+$`, 'u') : null;
    cache.set(key, verbForms(words.at(-1), to).map(([form, right, rest, next]) => [form, right, rest, from, next, lead]));
  }
  return cache.get(key);
};

/* 동사 앞에 붙여 적은 말을 찾을 때 볼 글자 수입니다. */
const LEAD_CHARS = 40;

/* 목록 `list`를 `letterOf`로 구한 첫 글자에 따라 묶은 `Map`을 돌려줍니다. 묶음 안의 순서는 원래 목록의 순서와 같습니다. */
function byFirstLetter(list, letterOf) {
  const groups = new Map();
  for (const item of list) {
    const letter = letterOf(item);
    if (groups.has(letter)) groups.get(letter).push(item);
    else groups.set(letter, [item]);
  }
  return groups;
}

/* `grouped`는 표에 적은 동사의 활용형을 첫 글자로 묶은 결과를 저장합니다. 규칙 문서를 읽은 뒤에는 표가 달라지지 않으므로 `formGroups`는 같은 표를 한 번만 묶습니다. */
const grouped = new WeakMap();
function formGroups(table) {
  if (!grouped.has(table)) grouped.set(table, byFirstLetter(longestFirst([...table].flatMap(([from, to]) => formsFor(from, to))), ([form]) => form[0]));
  return grouped.get(table);
}

/* `latest`에는 마지막으로 검사한 글을 저장합니다. 그 글의 한글 어절을 첫 글자로 묶은 결과도 함께 저장합니다. 같은 글에서 여러 표의 동사를 차례로 찾으므로 `wordGroups`는 저장한 결과를 다시 사용합니다. */
let latest = { text: null, groups: new Map() };
function wordGroups(text) {
  if (latest.text !== text) latest = { text, groups: byFirstLetter(text.matchAll(/(?<![가-힣])[가-힣]+/gu), ({ 0: word }) => word[0]) };
  return latest.groups;
}

/* 표에 적은 동사가 나온 자리입니다. `exempt`에 적은 구절 안에서 시작한 동사는 뺍니다. `그대로 두다`처럼 두 어절 이상인 항목은 첫 어절이 시작하는 곳을 찾은 자리로 봅니다. */
export function findVerbs(text, table, exempt = []) {
  const words = wordGroups(text);
  const hits = [];
  for (const [letter, forms] of formGroups(table ?? new Map())) {
    for (const { 0: word, index } of words.get(letter) ?? []) {
      let start = index;
      const found = forms.find(([form, , rest, , next, lead]) => {
        if (!word.startsWith(form) || !rest.test(word.slice(form.length)) || (next !== undefined && !next.test(text.slice(index + word.length)))) return false;
        const before = lead === null ? '' : lead.exec(text.slice(Math.max(0, index - LEAD_CHARS), index))?.[0];
        start = index - (before?.length ?? 0);
        return before !== undefined;
      });
      if (found !== undefined) hits.push({ key: found[3], from: text.slice(start, index) + found[0], to: found[1], index: start, word, at: index });
    }
  }
  if (hits.length === 0) return hits;
  const spans = exempt.filter((phrase) => phrase.length > 0).flatMap((phrase) => {
    const found = [];
    for (let at = text.indexOf(phrase); at !== -1; at = text.indexOf(phrase, at + 1)) found.push([at, at + phrase.length]);
    return found;
  });
  return hits.filter(({ index, at }) => !spans.some(([from, to]) => from <= at && index < to)).sort((a, b) => a.at - b.at);
}
