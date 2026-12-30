/* Commit 메시지의 문장 끝을 `수정함`, `추가됨`, `시간 초과임`처럼 명사형으로 변경합니다. 규칙 문서의 `commit-ending`이 `함`일 때만 적용합니다. */
import { isModifier, nominalForm } from './conjugate.mjs';
import { maskProtected } from './replace.mjs';
import { escapeRe, lineOf } from './text.mjs';

export const usesNominalEnding = (rules) => rules.commitEnding === '함';

/* `finalEndings`에 추가할 글자입니다. 이 글자로 끝난 문장도 산문 문장으로 보고 길이와 쉼표를 검사합니다. `씀`, `다름`처럼 다른 글자로 끝난 문장은 검사하지 않습니다. */
const NOMINAL_FINALS = ['함', '됨', '임', '음'];

/* Commit 메시지를 검사할 때 쓸 규칙입니다. 문장을 명사형으로 끝내게 했으면 명사형 종결을 줄이라는 규칙은 적용하지 않습니다. */
export const commitRules = (rules) =>
  (usesNominalEnding(rules) ? { ...rules, nominalizationEndings: [], finalEndings: [...rules.finalEndings, ...NOMINAL_FINALS] } : rules);

/* 문장이 끝날 수 있는 자리입니다. 마침표가 없어도 어절이 합니다체나 해요체의 종결 어미로 끝나면 문장이 끝난 것으로 봅니다. 물음표가 붙은 문장은 질문이므로 제외합니다. */
const AT_END = '(?=[.!]*[*_)\\]"\'”’]*(?:\\s|$))';
const LAST_WORD = new RegExp(`[가-힣]+${AT_END}`, 'gu');

/* 제목이나 목록 항목이 끝나는 자리입니다. 문장 가운데나 다음 줄로 이어지는 문장에서 표현을 삭제하면 뜻이 달라지므로, 다음 줄이 비었거나 다른 목록 항목일 때만 찾습니다. GitHub이 제목 끝에 붙이는 `(#12)` 같은 번호는 건너뜁니다. */
const AT_ITEM_END = '(?=[.!]*[*_)\\]"\'”’]*[ \\t]*(?:\\(#\\d+\\)[ \\t]*)?(?:$|\\n[ \\t]*(?:$|\\n|[-*+]\\s|\\d+[.)]\\s)))';

/*
 * `개선|수정>을 진행함=함`처럼 적은 `commit-phrases`의 항목을 정규 표현식으로 만듭니다. 조사는 `을`과 `를` 가운데 하나만 적어도 둘 다 찾습니다.
 * 앞말과 표현이 다른 줄에 있으면 찾지 않습니다. 제목과 본문을 한 줄로 합치지 않게 하기 위해서입니다. `=` 뒤를 비운 항목은 제목이나 목록 항목의 끝에서만 찾습니다.
 */
const phrases = new WeakMap();
function phrasesOf(rules) {
  const table = rules.commitPhrases;
  if (table === undefined) return [];
  if (!phrases.has(table)) {
    const parts = (side) => side.split('|').map((part) => part.trim()).filter((part) => part.length > 0);
    phrases.set(table, [...table].flatMap(([key, to]) => {
      const [names, expressions = ''] = key.split('>');
      if (parts(names).length === 0 || parts(expressions).length === 0) return [];
      const sources = parts(expressions).map((expression) => (/^[을를]\s/u.test(expression) ? `[을를][ \\t]+${escapeRe(expression.slice(1).trim())}` : `[ \\t]+${escapeRe(expression)}`));
      return [{ re: new RegExp(`(?<=${parts(names).map(escapeRe).join('|')})(?:${sources.join('|')})${to.length > 0 ? AT_END : AT_ITEM_END}`, 'giu'), to }];
    }));
  }
  return phrases.get(table);
}

/* `전체적인`, `단계적`, `새로운`, `설정 값의`, `모든`처럼 뒤의 명사를 꾸미는 말입니다. `회의`, `문의`처럼 `의`로 끝난 명사와 `실적`, `목적`처럼 `적`으로 끝난 명사는 제외합니다. */
const ATTRIBUTE = /(?:적인|(?<![실목추흔누면업서유])적|로운|[가-힣]운|빠른|(?<![회문협합논동주정건심질품편명발])의)$|^(?:큰|작은|긴|짧은|좋은|같은|새|첫|모든|여러|각종|이번|지난|다른|어떤|이|그|저|이런|그런)$/u;

/* `필요한 수정`, `담당자의 검토`처럼 앞말이 명사를 꾸미는지 봅니다. 이런 명사 뒤의 `을 진행함`을 `함`으로 줄이면 `필요한 수정함` 같은 비문이 됩니다. 앞말이 앞줄에 있어도 확인합니다. */
function hasAttribute(before) {
  const [, word = ''] = /(\S+)(?:[ \t]+|[ \t]*\n[ \t]*)\S+$/u.exec(before) ?? [];
  const bare = word.replace(/^[^가-힣A-Za-z0-9]+/u, '');
  return isModifier(bare) || ATTRIBUTE.test(bare);
}

/* 찾은 자리를 뒤에서부터 변경하고 무엇을 몇 번 변경했는지 모읍니다. */
function replaceAll(text, hits, changes) {
  let out = text;
  for (const { index, from, to } of [...hits].reverse()) {
    out = out.slice(0, index) + to + out.slice(index + from.length);
    const label = from.trim();
    const key = `${label}=${to}`;
    changes.set(key, { from: label, to, count: (changes.get(key)?.count ?? 0) + 1 });
  }
  return out;
}

/*
 * 문장 끝을 찾는 함수(`endings`)와 `commit-phrases`의 표현을 찾는 함수(`phrases`)를 돌려줍니다.
 * 코드, 따옴표 안의 글, 주소에서는 찾지 않습니다. 다만, 사용자가 복사해 쓸 글을 담은 코드 블록에서는 찾습니다.
 * `options.range`와 `options.before`의 뜻은 `findReplacements`와 같습니다.
 */
function endingHits(text, rules, { range = [0, text.length], before } = {}) {
  const oldLines = typeof before === 'string' ? new Set(before.split('\n').map((line) => line.trim())) : null;
  const lineAt = (index) => {
    const end = text.indexOf('\n', index);
    return text.slice(text.lastIndexOf('\n', index - 1) + 1, end === -1 ? text.length : end);
  };
  const inside = (index, length) => index >= range[0] && index + length <= range[1] && !oldLines?.has(lineAt(index).trim());
  return {
    endings: () => [...maskProtected(text, rules, 'commit').matchAll(LAST_WORD)].flatMap(({ 0: word, index }) => {
      const form = nominalForm(word);
      const at = form === null ? -1 : index + word.length - form.from.length;
      return form === null || !inside(at, form.from.length) ? [] : [{ index: at, from: form.from, to: form.to, word, shown: word.slice(0, word.length - form.from.length) + form.to }];
    }),
    phrases: ({ re, to }) => {
      const masked = maskProtected(text, rules, 'commit');
      /* 코드와 따옴표 안의 글은 공백으로 바뀌어 있습니다. 찾은 자리가 원문과 다르면 그 안에 코드나 인용한 말이 있으므로 변경하지 않습니다. */
      const intact = ({ 0: from, index }) => text.startsWith(from, index);
      return [...masked.matchAll(re)].filter((m) => intact(m) && inside(m.index, m[0].length) && !hasAttribute(masked.slice(0, m.index))).map(({ 0: from, index }) => ({ index, from, to }));
    },
  };
}

/* 문장 끝을 명사형으로 변경한 글과 변경한 내용을 돌려줍니다. 문장 끝을 변경한 뒤 `commit-phrases`에 적은 표현을 짧게 줄입니다. */
export function nominalizeCommit(text, rules, options = {}) {
  if (!usesNominalEnding(rules) || typeof text !== 'string' || text.length === 0) return { text, changes: [] };
  const changes = new Map();
  let range = options.range;
  let out = text;
  const apply = (hits) => {
    const next = replaceAll(out, hits, changes);
    if (range !== undefined) range = [range[0], range[1] + next.length - out.length];
    out = next;
  };
  apply(endingHits(out, rules, { ...options, range }).endings());
  for (const phrase of phrasesOf(rules)) apply(endingHits(out, rules, { ...options, range }).phrases(phrase));
  return { text: out, changes: [...changes.values()] };
}

/* 합니다체나 해요체로 끝낸 문장과 `추가하였음`처럼 `추가함`으로 줄여 쓸 문장을 알립니다. 해라체 문장과 요청하는 문장은 알리지 않습니다. Hook을 실행하지 않는 환경에서도 알 수 있게 검사 명령의 결과에 표시합니다. */
export function commitEndingViolations(text, rules) {
  if (!usesNominalEnding(rules)) return [];
  const hits = endingHits(text, rules).endings();
  if (hits.length === 0) return [];
  const [{ word, shown, index }] = hits;
  return [{
    rule: 'commit-ending',
    detail: `Commit 메시지의 문장 끝을 ${JSON.stringify(word)}에서 ${JSON.stringify(shown)}으로 변경합니다.${hits.length > 1 ? ` 이런 문장이 ${hits.length}개입니다.` : ''}`,
    line: lineOf(text, index),
  }];
}
