/*
 * Bot이 자기 자신을 `제가`, `저는`, `저희`처럼 1인칭으로 부른 곳을 찾는 규칙입니다.
 * 검사하는 쪽이 `checkText`에 `{ bot: true }`를 넘긴 글에만 적용합니다.
 */
import { escapeRe, lineOf, stripQuoted } from '../text.mjs';

export const SELF_REFERENCE_HINT =
  '주어를 빼고 할 일과 결과만 쓰십시오. 봇을 부르는 방법을 알려 드릴 때는 화면에 보이는 봇의 이름을 적으십시오.';

/* 목록 항목을 읽습니다. 끝에 `-`를 붙인 항목은 그 글자로 시작하는 어절을 모두 잡고, 붙이지 않은 항목은 어절이 그 말과 같을 때만 잡습니다. */
function formsOf(list) {
  return (list ?? [])
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .map((item) => (item.endsWith('-') ? { text: item.slice(0, -1).trim(), prefix: true } : { text: item, prefix: false }))
    .filter((form) => form.text.length > 0);
}

/* `bot-self-exempt`에 적은 구절이 차지하는 구간입니다. */
function exemptSpans(text, phrases) {
  const spans = [];
  for (const phrase of phrases ?? []) {
    if (phrase.length === 0) continue;
    for (let at = text.indexOf(phrase); at !== -1; at = text.indexOf(phrase, at + 1)) spans.push([at, at + phrase.length]);
  }
  return spans;
}

/* 보고에 보여 줄 구절의 최대 글자 수입니다. */
const MAX_SHOWN = 30;

export function selfReferenceViolations(text, rules) {
  const words = formsOf(rules.botSelfWords);
  const possessives = formsOf(rules.botSelfPossessive).filter((form) => !form.prefix);
  if (words.length === 0 && possessives.length === 0) return [];
  const plain = stripQuoted(text);
  const spans = exemptSpans(plain, rules.botSelfExempt);
  /* 찾은 자리가 예외 구절 안에서 시작하면 잡지 않습니다. `제 역할을`은 `제 역할` 안에서 시작합니다. */
  const exempt = (from) => spans.some(([a, b]) => a <= from && from < b);
  const out = [];
  const seen = new Set();
  const push = (at, phrase) => {
    if (seen.has(at)) return;
    seen.add(at);
    const shown = phrase.length > MAX_SHOWN ? `${phrase.slice(0, MAX_SHOWN)}…` : phrase;
    out.push({
      rule: 'self-reference',
      detail: `봇이 자기 자신을 1인칭으로 불렀습니다: ${JSON.stringify(shown)}. ${SELF_REFERENCE_HINT}`,
      line: lineOf(text, at),
    });
  };
  /* 1) 어절 전체가 1인칭 대명사와 조사인 곳입니다. 앞에 한글이 붙은 자리(`문제가`의 `제가`)는 다른 낱말의 일부로 봅니다. */
  for (const m of plain.matchAll(/(?<![가-힣])[가-힣]+/gu)) {
    const hit = words.find((form) => (form.prefix ? m[0].startsWith(form.text) : m[0] === form.text));
    if (hit === undefined || exempt(m.index)) continue;
    push(m.index, m[0]);
  }
  /* 2) 띄어 쓴 뒤 명사가 오는 1인칭 관형어(`제 자격 증명`)입니다. `제`를 1인칭이 아닌 뜻으로 자주 쓰는 `제 역할`, `제 시간` 같은 구절은 `bot-self-exempt`로 뺍니다. */
  for (const form of possessives) {
    const re = new RegExp(`(?<![가-힣])${escapeRe(form.text)}[ \\t]+([가-힣]+)`, 'gu');
    for (const m of plain.matchAll(re)) {
      if (exempt(m.index)) continue;
      push(m.index, m[0]);
    }
  }
  out.sort((a, b) => a.line - b.line);
  return out;
}
