/* 이름표나 문장 뒤에 붙인 콜론을 찾습니다. */
import { maskAddresses, stripQuoted } from '../text.mjs';

/* 시각, 비율, 출처의 쪽수, 각주 번호, emoji 이름처럼 표기에 원래 들어가는 콜론입니다. */
const NOTATIONS = [
  /\d:(?=\d)|\d\s:\s(?=\d)/gu,
  /\[[^\]\n]*\d:[^\]\n]*\]/gu,
  /\d\(\d+\):\s?(?=\d)/gu,
  /^[ \t]*\[[^\]\n]+\]:/gmu,
  /:[a-z0-9_+-]+:|::/gu,
];

/* `key:value`처럼 영어 낱말 사이에 붙여 쓴 콜론은 표기로 봅니다. 한글 뒤의 콜론과 전각 콜론은 뒤에 무엇이 와도 찾습니다. */
const COLON = /(?<=[가-힣]):|:(?=[\s*_)\]"'(]|$|[가-힣])|：/gu;

/* 이 어미로 끝나면 문장으로 봅니다. `개요`나 `필요`처럼 어미와 끝 글자만 같은 명사는 문장으로 보지 않습니다. */
const SENTENCE_END = /(?:니다|니까|십시오|세요|[아어해예에네군지까]요|[한된이있없]다|죠)$/u;

/* 이름표 뒤의 글에 마침표로 끝난 문장이 있는지 봅니다. 메일 제목은 `요금이 변경됩니다`처럼 마침표 없이 문장으로 쓰기도 하므로 마침표가 없으면 값으로 봅니다. */
const hasSentence = (value) => value.split(/(?<=\.)\s+/u).some((part) => part.endsWith('.') && SENTENCE_END.test(part.replace(/\.+$/u, '')));

/* Commit 제목의 종류 이름과 `Reviewed-by` 같은 trailer입니다. PR의 제목과 본문에도 같은 형식을 사용합니다. */
const COMMIT_TYPE = /^[a-z]+(?:\([^)\n]*\))?!?$/u;
const TRAILER = /^(?:[A-Z][A-Za-z]*(?:-[A-Za-z]+)+|BREAKING[ -]CHANGE|Refs|Closes|Fixes|Resolves)$/u;

const blank = (s) => s.replace(/[^\n]/gu, ' ');
const bare = (s) => s.replace(/^\s*(?:(?:[-*+#]+|\d+[.)])\s+)*/u, '').replace(/[*_~]+/gu, '').trim();

/* 줄의 `index` 자리에 있는 콜론 앞의 이름표입니다. 앞 문장과 앞 표 칸은 제외합니다. 닫히지 않은 괄호가 있으면 그 괄호 앞의 말도 제외합니다. */
const labelBefore = (line, index) => bare(line.slice(0, index).split(/(?<=[.!?])\s+|\||\((?![^()]*\))/u).at(-1));

/*
 * `raw`는 코드를 가리기 전의 글입니다. `labels`에는 사용자가 요청에 콜론을 붙여 쓴 이름표를 넘깁니다. 이 이름표 뒤의 콜론은 찾지 않습니다.
 * `comment`가 true이면 소스 주석으로 보고 `TODO:`처럼 한글 없이 쓴 이름표 뒤의 콜론도 찾지 않습니다.
 */
export function findColons(text, rules, { raw = text, target = 'chat', comment = false, labels = new Set() } = {}) {
  if (!Array.isArray(rules.colonExempt)) return [];
  const prose = text.replace(/^---\n[\s\S]*?\n---(?=\n|$)/u, blank);
  const masked = NOTATIONS.reduce((out, re) => out.replace(re, blank), maskAddresses(stripQuoted(prose)));
  const rawLines = raw.split('\n');
  const proseLines = prose.split('\n');
  const hits = [];
  let start = 0;
  masked.split('\n').forEach((line, i) => {
    const from = start;
    start += line.length + 1;
    if (!/[가-힣]/u.test(line) || /^\s*>/u.test(line)) return;
    for (const { index } of line.matchAll(COLON)) {
      const rawLine = rawLines[i] ?? line;
      const label = labelBefore(rawLine, index);
      const rest = bare(rawLine.slice(index + 1).split('|')[0]);
      const hangul = /[가-힣]/u.test(line.slice(0, index));
      if (labels.has(label) || (comment && !hangul)) continue;
      if ((target === 'commit' || target === 'post') && !hangul && ((i === 0 && COMMIT_TYPE.test(label)) || TRAILER.test(label))) continue;
      if (rules.colonExempt.includes(label) && !hasSentence(rest)) continue;
      hits.push({ index: from + index, line: i + 1, label, proseLabel: labelBefore(proseLines[i], index), sentence: SENTENCE_END.test(label), atEnd: rest.length === 0, heading: /^ {0,3}#{1,6}\s/u.test(rawLine) });
    }
  });
  return hits;
}

/* 사용자가 요청에 콜론을 붙여 쓴 이름표입니다. */
export const labelsIn = (request, rules) =>
  new Set(typeof request === 'string' ? findColons(request.normalize('NFC'), rules).map(({ label }) => label) : []);

/* 보고에 보여 줄 이름표의 최대 글자 수입니다. 이보다 길면 끝부분만 보여 줍니다. */
const MAX_SHOWN = 30;

/* 콜론을 쓴 자리에 맞는 수정 방법입니다. */
function adviceFor(hits) {
  if (hits.every(({ sentence }) => sentence)) return '문장은 마침표로 끝내고 이어지는 내용은 다음 문장이나 목록으로 씁니다.';
  if (hits.every(({ heading }) => heading)) return '제목은 콜론 없이 명사구로 씁니다.';
  if (hits.every(({ atEnd }) => atEnd)) return '목록 앞의 이름표에서는 콜론만 삭제하고 문단 앞의 이름표는 이어지는 문장에 넣어 씁니다.';
  return '`검증: 통과`를 `검증을 통과했습니다`로 쓰는 것처럼 콜론 없이 문장으로 씁니다.';
}

const shorten = (label) => (label.length > MAX_SHOWN ? `…${label.slice(-MAX_SHOWN)}` : label);

export function colonViolations(text, rules, options) {
  const byLine = new Map();
  for (const hit of findColons(text, rules, options)) byLine.set(hit.line, [...(byLine.get(hit.line) ?? []), hit]);
  return [...byLine].map(([line, hits]) => {
    const labels = hits.map(({ label }) => JSON.stringify(shorten(label))).join(', ');
    /* PreToolUse hook은 이 값으로 편집 전에도 있던 위반인지 판단합니다. 인라인 코드가 든 이름표로 비교하면 명령이나 파일 이름만 변경해도 새 위반으로 보므로 인라인 코드를 공백으로 바꾼 이름표를 씁니다. 다만, 이름표 가운데에 든 인라인 코드의 길이가 달라지면 새 위반으로 봅니다. */
    const key = hits.map(({ proseLabel }) => shorten(proseLabel)).join('\n');
    return { rule: 'colon', detail: `${labels} 뒤에 콜론을 썼습니다. ${adviceFor(hits)}`, line, key };
  });
}
