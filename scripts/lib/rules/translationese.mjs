/* 번역투를 찾는 규칙입니다. */
import { verbHead, verbSource } from '../conjugate.mjs';
import { lazy, lineOf, maskTitles } from '../text.mjs';
import { quoteChoices } from './terms.mjs';

/* `@latin:` 규칙에서 목적어로 보는 영어 낱말입니다. */
const LATIN_WORD = "[A-Za-z][A-Za-z0-9'’]*(?:[-.][A-Za-z0-9]+)*";

/* 목적어에 붙는 조사입니다. */
const OBJECT_PARTICLE = '[을를]';

/* `object-verbs` 항목은 `효과는 재지 않았습니다`처럼 목적어를 `은`, `는`으로 앞에 내세운 문장도 봅니다. */
const OBJECT_OR_TOPIC_PARTICLE = '[을를은는]';

const LATIN_PREFIX = '@latin:';

/* 목적어와 조사 사이에 넣은 괄호 설명입니다. `저장소(docs/wiki)를`처럼 씁니다. */
const PAREN_NOTE = '(?:\\s*\\([^()\\n]{0,80}\\))?';

function escape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* 세로줄로 나눈 말의 목록을 만듭니다. */
const partsOf = (left) => left.split('|').map((part) => part.trim()).filter((part) => part.length > 0);

/* 세로줄로 나눈 말을 정규 표현식 pattern 하나로 만듭니다. */
const alternation = (left) => partsOf(left).map(escape).join('|');

/* `발휘하다`처럼 기본형으로 적은 동사는 활용형까지 찾고, `다`로 끝나지 않는 말은 글자 그대로 찾는 정규 표현식 pattern을 만듭니다. */
const verbAlternation = (left) => partsOf(left).map((part) => verbSource(part) ?? escape(part)).join('|');

/* 세로줄로 나눈 말마다, 그 말을 쓴 글에 반드시 들어 있는 글자를 구합니다. 동사의 기본형이면 활용해도 달라지지 않는 앞부분이고, 아니면 적은 말 전체입니다. */
const headsOf = (left) => partsOf(left).map((part) => verbHead(part) ?? part);

/* 정규 표현식은 활용형의 앞부분까지만 찾습니다. 그래서 보고할 때는 뒤에 이어진 한글까지 보여 줍니다. */
const wholeWord = (text, { 0: found, index }) => (found + /^[가-힣]*/u.exec(text.slice(index + found.length))[0]).trim();

/* 대신 쓸 말을 안내합니다. 마침표로 끝나는 문장이면 그 문장을 그대로 보여 줍니다. `또는`으로 나눈 말이 여럿이면 따로 인용하고 문맥에 맞는 말을 고르게 합니다. */
export function advise(right) {
  if (right.length === 0) return '';
  if (right.endsWith('.')) return ` ${right}`;
  const choices = right.split(/\s+또는\s+/u).filter((choice) => choice.trim().length > 0);
  if (choices.length < 2) return ` ${quoteChoices(right)}처럼 수정할 수도 있습니다.`;
  return ` ${choices.map((choice) => JSON.stringify(choice.trim())).join(', ')} 가운데 문맥에 맞는 말로 수정할 수도 있습니다.`;
}

/* `object-verbs`의 목적어 뒤에 붙는 접미사 `-들`과 `agent 두 개를`, `skill 하나를`처럼 목적어와 조사 사이에 넣은 수량 표현입니다. */
const PLURAL_OR_COUNT = '들?(?:\\s+(?:[가-힣0-9]+\\s*개|하나|둘|셋))?';

/* 목적어와 동사 사이에 다른 목적어, 다른 동사의 연결 어미, 문장이 끝나는 곳, 표 칸을 나누는 기호 가운데 하나가 있는지 볼 때 씁니다. `영향을 주려고 일부러 만드는`에서 `영향을`은 `만드는`의 목적어가 아닙니다. */
const OTHER_CLAUSE = /(?:[을를]|[.!?…]|려고|면서|도록|지만|므로|니까|하고|하며|하여|해서|되고|되며|되어|돼서)\s|\|/u;

/* `compiled`는 표의 항목을 `build`로 변환한 결과를 저장합니다. 규칙 문서를 읽은 뒤에는 표가 달라지지 않으므로 `compile`은 같은 표를 한 번만 변환합니다. 정규 표현식은 이때 만들지 않고 글에서 찾을 때 만듭니다. */
const compiled = new WeakMap();
function compile(table, build) {
  if (table === undefined) return [];
  if (!compiled.has(table)) compiled.set(table, [...table].map(([key, right]) => ({ right, ...build(key) })));
  return compiled.get(table);
}

/* 규칙 키 `translationese-patterns`의 항목 하나를 구절로 나눕니다. 항목 하나에 여러 구절을 `|`로 나눠 적을 수 있기 때문입니다. */
const phrasesOf = (key) => ({ phrases: partsOf(key) });

/* 한 글자 낱말로 시작하는 말은 앞에 한글이 붙은 자리에서 찾지 않습니다. 그래야 `본 상태가 되`를 `기본 상태가 됩니다`에서 찾지 않습니다. */
const phraseAlternation = (left) => partsOf(left).map((part) => `${/^[가-힣]\s/u.test(part) ? '(?<![가-힣])' : ''}${verbSource(part) ?? escape(part)}`).join('|');

/* 규칙 키 `literal-verbs`의 항목 하나를 찾는 정규 표현식을 만듭니다. `@latin:`을 붙인 항목은 영어 낱말과 목적격 조사 뒤에 그 동사가 오는 문장을 찾습니다. 조사와 동사 사이에는 낱말이 두 개까지 올 수 있습니다. 숫자 바로 뒤에 붙은 `cm`, `%p` 같은 단위는 목적어로 보지 않습니다. */
function literalVerbOf(key) {
  const latin = key.startsWith(LATIN_PREFIX);
  const left = latin ? key.slice(LATIN_PREFIX.length) : key;
  const re = lazy(() => (latin ? new RegExp(`(?<![0-9%A-Za-z])(${LATIN_WORD})${PAREN_NOTE}\\s*${OBJECT_PARTICLE}\\s+(?:\\S+\\s+){0,2}(?:${verbAlternation(left)})`, 'gu') : new RegExp(`(?:${phraseAlternation(left)})`, 'u')));
  return { latin, heads: headsOf(left), re };
}

/* 규칙 키 `object-verbs`의 `목적어>동사` 형식 항목 하나를 찾는 정규 표현식을 만듭니다. 조사와 동사 사이에는 낱말이 두 개까지 올 수 있습니다. 영어 목적어는 문장 첫머리에서 `Skill을`처럼 대문자로 쓰므로 대소문자를 구분하지 않습니다. `useragent`의 `agent`처럼 다른 영어 낱말의 일부인 글자는 목적어로 보지 않습니다. */
function objectVerbOf(key) {
  const [nouns, verbs = ''] = key.split('>');
  const re = lazy(() => new RegExp(`(?<![가-힣])(?<![A-Za-z0-9_](?=[A-Za-z]))(${alternation(nouns)})${PLURAL_OR_COUNT}${PAREN_NOTE}\\s*${OBJECT_OR_TOPIC_PARTICLE}\\s+((?:\\S+\\s+){0,2}?)(${verbAlternation(verbs)})`, 'giu'));
  return { objects: partsOf(nouns.toLowerCase()), heads: headsOf(verbs.toLowerCase()), re };
}

/* `object-verbs` 항목의 정규 표현식 `re`에 맞는 첫 자리를 찾습니다. 목적어와 동사 사이에 다른 목적어, 다른 동사의 연결 어미, 문장이 끝나는 곳, 표 칸을 나누는 기호 가운데 하나가 있으면 그 자리는 건너뛰고 다음 자리를 찾습니다. 동사가 예외 구절의 구간 `spans` 안에서 시작하는 자리도 건너뜁니다. */
function objectVerbHit(text, re, spans) {
  re.lastIndex = 0;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    const at = m.index + m[0].length - m[3].length;
    if (!OTHER_CLAUSE.test(m[2]) && !spans.some(([from, to]) => from <= at && at < to)) return m;
    re.lastIndex = m.index + 1;
  }
  return null;
}

/* `translationese-exempt`나 `object-verb-exempt`에 적은 구절이 차지하는 구간입니다. */
function exemptSpans(text, phrases) {
  const spans = [];
  for (const phrase of phrases ?? []) {
    if (phrase.length === 0) continue;
    for (let at = text.indexOf(phrase); at !== -1; at = text.indexOf(phrase, at + 1)) spans.push([at, at + phrase.length]);
  }
  return spans;
}

/*
 * 구절이 나온 자리 가운데 예외 구절과 겹치지 않은 첫 자리를 돌려줍니다. 없으면 -1입니다.
 * 예외에 `관심을 가`처럼 앞부분만 적으면 `관심을 가집니다`와 `관심을 가지는`은 둘 다 찾지 않습니다. `에 있어야`처럼 뒷부분만 적으면 `이 문제에 있어야`를 찾지 않습니다.
 */
function firstOutside(text, wrong, spans) {
  for (let at = text.indexOf(wrong); at !== -1; at = text.indexOf(wrong, at + 1)) {
    if (!spans.some(([from, to]) => from < at + wrong.length && at < to)) return at;
  }
  return -1;
}

/* 굵은 글씨 표시입니다. */
const BOLD = '(?:\\*\\*|__)';

/* 줄 앞의 목록 표시입니다. */
const LIST = '(?:[-*+][ \\t]+|\\d+[.)][ \\t]+)?';

/* 표 머리글 바로 아래에 두는 구분 줄인지 봅니다. */
function isTableRule(line) {
  return line.includes('|') && line.includes('-') && /^[\s|:-]+$/u.test(line);
}

/* 표 줄을 칸으로 나눕니다. */
function tableCells(line) {
  return line.trim().replace(/^\|/u, '').replace(/\|$/u, '').split('|');
}

/* 칸에서 공백, 굵은 글씨 표시, 끝의 물음표나 콜론 하나를 뗍니다. */
function bareCell(cell) {
  return cell.trim().replace(/^(?:\*\*|__)|(?:\*\*|__)$/gu, '').trim().replace(/[?？:：]$/u, '').trim();
}

/* 제목이나 항목 이름이 그 낱말 하나뿐인 첫 줄의 번호를 돌려줍니다. 없으면 0입니다. */
function headingLineOf(lines, word) {
  const w = escape(word);
  /* `## 왜`, `### 왜?`, `## **왜**`처럼 제목 전체가 그 낱말인 줄입니다. */
  const heading = new RegExp(`^ {0,3}#{1,6}[ \\t]+${BOLD}?${w}[ \\t]*[?？:：]?${BOLD}?[ \\t]*#*[ \\t]*$`, 'u');
  /* `**왜**`처럼 굵은 글씨만 쓴 줄과 `왜:`, `**왜:**`, `**왜**:`처럼 콜론 앞에 둔 항목 이름입니다. */
  const label = new RegExp(
    `^[ \\t]*${LIST}(?:${BOLD}${w}[ \\t]*[?？]?${BOLD}[ \\t]*$|${BOLD}${w}[ \\t]*[:：]${BOLD}|${BOLD}${w}${BOLD}[ \\t]*[:：]|${w}[ \\t]*[:：])`,
    'u',
  );
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (heading.test(line) || label.test(line)) return i + 1;
    /* 표에서는 구분 줄 바로 위에 있는 머리글 칸만 봅니다. */
    if (i + 1 < lines.length && line.includes('|') && isTableRule(lines[i + 1]) && tableCells(line).some((cell) => bareCell(cell) === word)) {
      return i + 1;
    }
  }
  return 0;
}

/* 대신 쓸 이름이 여럿이면 `또는`으로 나눠 따로 인용합니다. 그래야 `문제 및 원인 또는 배경`에서 `및`과 `또는`이 무엇을 묶는지 헷갈리지 않습니다. */
function adviseNames(right) {
  const names = right.split(/\s+또는\s+/u).map((name) => name.trim()).filter((name) => name.length > 0);
  const like = names.length > 0 ? `${names.map((name) => JSON.stringify(name)).join(' 또는 ')}처럼 ` : '';
  return ` 그 절이나 항목에 담은 내용이 드러나게 ${like}수정할 수도 있습니다.`;
}

export function translationeseViolations(source, rules) {
  /* 책과 논문의 제목은 원문 그대로 적어야 하므로 검사하지 않습니다. */
  const text = maskTitles(source);
  const out = [];

  /* 1) 번역투 구절입니다. `translationese-exempt`에 적은 구절과 겹친 자리는 건너뜁니다. 그래서 근거를 뜻하는 `법에 의해`는 잡지 않습니다. */
  const spans = exemptSpans(text, rules.translationeseExempt);
  for (const { phrases, right } of compile(rules.translationesePatterns, phrasesOf)) {
    /* 한 항목에 여러 구절을 적었으면 가장 앞에 나온 구절 하나만 알립니다. */
    const [first] = phrases
      .map((wrong) => ({ wrong, idx: firstOutside(text, wrong, spans) }))
      .filter(({ idx }) => idx !== -1)
      .sort((a, b) => a.idx - b.idx);
    if (first === undefined) continue;
    out.push({
      rule: 'translationese',
      detail: `번역투일 수 있습니다: ${JSON.stringify(first.wrong)}.${advise(right)}`,
      line: lineOf(text, first.idx),
    });
  }

  /* 2) 영어 동사나 표현을 그대로 옮긴 말입니다. */
  for (const { latin, heads, re, right } of compile(rules.literalVerbs, literalVerbOf)) {
    if (!heads.some((head) => text.includes(head))) continue;
    if (latin) {
      /* `literal-verb-exempt`에 든 영어 낱말은 건너뜁니다. */
      const exempt = new Set(rules.literalVerbExempt.map((w) => w.toLowerCase()));
      const exemptRe =
        exempt.size === 0 ? null : new RegExp(`\\b(?:${[...exempt].map(escape).join('|')})\\b`, 'iu');
      let m = null;
      for (const candidate of text.matchAll(re())) {
        if (exempt.has(candidate[1].toLowerCase())) continue;
        /* 첫 낱말과 동사 사이에 예외 낱말이 있으면 건너뜁니다. */
        if (exemptRe !== null && exemptRe.test(candidate[0].slice(candidate[1].length))) continue;
        m = candidate;
        break;
      }
      if (m === null) continue;
      out.push({
        rule: 'literal-verb',
        detail: `영어 목적어 ${JSON.stringify(m[1])} 뒤에 직역 동사를 썼습니다: ${JSON.stringify(m[0].trim().slice(0, 40))}.${advise(right)}`,
        line: lineOf(text, m.index),
      });
      continue;
    }
    const m = re().exec(text);
    if (m === null) continue;
    out.push({
      rule: 'literal-verb',
      detail: `직역 표현을 썼습니다: ${JSON.stringify(wholeWord(text, m))}.${advise(right)}`,
      line: lineOf(text, m.index),
    });
  }

  /* 3) 정해 둔 낱말이 목적어일 때만 잡는 직역 동사입니다. `>` 앞에 목적어 낱말을, 뒤에 동사의 기본형이나 활용형의 앞부분을 적습니다. 낱말 앞에 한글이 붙어 있으면 `목표`, `실행`처럼 다른 낱말의 일부로 보고 잡지 않습니다. */
  const objectSpans = exemptSpans(text, rules.objectVerbExempt);
  const lower = text.toLowerCase();
  const inText = (word) => lower.includes(word);
  for (const { objects, heads, re, right } of compile(rules.objectVerbs, objectVerbOf)) {
    const m = objects.some(inText) && heads.some(inText) ? objectVerbHit(text, re(), objectSpans) : null;
    if (m === null) continue;
    out.push({
      rule: 'literal-verb',
      detail: `목적어 ${JSON.stringify(m[1])} 뒤에 직역 동사를 썼습니다: ${JSON.stringify(wholeWord(text, m).slice(0, 40))}.${advise(right)}`,
      line: lineOf(text, m.index),
    });
  }

  /* 4) 제목이나 항목 이름을 영어 낱말 그대로 옮긴 것입니다. 제목이나 항목 이름이 `translationese-headings`에 적은 낱말 하나뿐인 줄을 잡습니다. `## 왜 이런 일이 생기나`처럼 다른 말이 붙은 제목과 `>`로 시작하는 인용 줄은 잡지 않습니다. */
  let lines = null;
  for (const [word, right] of rules.translationeseHeadings ?? []) {
    lines ??= text.split('\n');
    const line = headingLineOf(lines, word);
    if (line === 0) continue;
    out.push({
      rule: 'translationese',
      detail: `제목이나 항목 이름을 영어 낱말 그대로 옮겼을 수 있습니다: ${JSON.stringify(word)}.${adviseNames(right)}`,
      line,
    });
  }

  out.sort((a, b) => a.line - b.line);
  return out;
}
