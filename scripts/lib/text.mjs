/* 텍스트를 규칙에 넘기기 전에 다듬고 나누는 공용 도구입니다. */

/* 한글 음절, 자모, 호환 자모입니다. */
export const HANGUL_SYLLABLE = /[가-힣]/u;
export const HANGUL_ANY = /[가-힣ᄀ-ᇿ㄰-㆏]/u;

/* 목록 표시입니다. */
export const LIST_MARK = /^\s*(?:[-*+]\s|\d+[.)]\s)/;

/* 정규 표현식에서 특별한 뜻이 있는 글자를 escape해 글자 그대로 찾게 합니다. */
export function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* `build`의 결과를 돌려주는 함수를 만듭니다. 돌려받은 함수는 처음 호출했을 때만 `build`를 실행하고 그 뒤에는 저장한 결과를 돌려줍니다. Hook은 실행할 때마다 규칙 문서를 새로 읽고 정규 표현식도 다시 만듭니다. 그래서 글을 검사하는 데 필요 없는 정규 표현식까지 만들면 hook이 느려집니다. */
export function lazy(build) {
  let made;
  return () => (made ??= { value: build() }).value;
}

/* 문자 위치를 1부터 시작하는 줄 번호로 바꿉니다. */
export function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

/* 줄 수를 유지하면서 내용만 공백으로 바꿉니다. */
function blank(s) {
  return s.replace(/[^\n]/g, ' ');
}

/* 코드 블록을 여는 줄과 닫는 줄입니다. 백틱이나 물결표를 세 개 이상 씁니다. */
const FENCE_OPEN = /^\s*(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE = /^\s*(`{3,}|~{3,})\s*$/;

/* 줄마다 코드 블록을 여닫는 줄(`fence`), 코드 블록 안(`code`), 그 밖(`text`) 가운데 무엇인지 정합니다.
   CommonMark 규칙대로, 닫는 fence에는 여는 fence와 같은 글자를 같은 개수 이상 써야 합니다. 따라서 백틱 네 개로 연 코드 블록 안에 있는 백틱 세 개짜리 줄은 코드 블록을 닫지 않습니다.
   닫지 않은 코드 블록은 글 끝까지 이어집니다. */
function fenceLines(lines) {
  let open = null;
  return lines.map((line) => {
    if (open === null) {
      const m = FENCE_OPEN.exec(line);
      /* 백틱으로 연 코드 블록의 info string에는 백틱이 들어갈 수 없습니다. 들어 있으면 인라인 코드입니다. */
      if (m === null || (m[1][0] === '`' && m[2].includes('`'))) return { kind: 'text' };
      open = { char: m[1][0], size: m[1].length, info: m[2].trim() };
      return { kind: 'fence' };
    }
    const close = FENCE_CLOSE.exec(line);
    if (close !== null && close[1][0] === open.char && close[1].length >= open.size) {
      open = null;
      return { kind: 'fence' };
    }
    return { kind: 'code', info: open.info };
  });
}

/* 코드 블록과 인라인 코드를 공백으로 바꿉니다. */
export function stripCode(text) {
  const lines = text.split('\n');
  const marks = fenceLines(lines);
  return lines
    .map((line, i) => (marks[i].kind === 'text' ? line : blank(line)))
    .join('\n')
    /* 한 줄 안에서 백틱 세 개로 감싼 코드입니다. */
    .replace(/```[^\n]*?```/g, blank)
    .replace(/`[^`\n]*`/g, blank);
}

/* 사용자가 복사해 쓸 글이 들어 있을 수 있는 코드 블록의 언어 이름입니다. */
const PROSE_FENCES = ['', 'text', 'txt', 'plain', 'plaintext', 'md', 'markdown'];

/* 명령을 실행한 결과를 담는 코드 블록의 언어 이름입니다. */
const OUTPUT_FENCES = ['console', 'output', 'log', 'logs', 'terminal', 'shell-session'];

/* 입력한 명령이나 program이 출력한 오류를 옮긴 줄입니다. */
const OUTPUT_LINE = /^\s*(?:\$\s|(?:치명적 )?(?:오류|에러|경고|error|warning|fatal)\s*[:\]]|(?:bash|sh|zsh|ls|cat|cp|mv|rm|cd|git|npm|node|python3?):\s)/imu;

/*
 * 코드 블록을 차례로 돌려줍니다. `first`와 `last`는 여닫는 줄의 번호이며 0부터 시작합니다.
 * 사용자가 복사해 쓸 한국어 글을 담은 블록이면 `prose`가 true입니다. 언어 이름이 없거나 `text`, `md`처럼 글을 뜻하고, 한글이 20자 이상이면서 글자의 절반 이상이고, 명령이나 오류를 옮긴 줄이 없어야 합니다.
 * 실행 결과를 옮긴 블록이면 `output`이 true입니다.
 */
export function fencedBlocks(text) {
  const lines = text.split('\n');
  const marks = fenceLines(lines);
  const blocks = [];
  let open = null;
  marks.forEach((mark, i) => {
    if (mark.kind === 'fence' && open === null) {
      open = { first: i, last: lines.length, body: [], info: FENCE_OPEN.exec(lines[i])[2].trim().split(/\s/)[0].toLowerCase() };
    } else if (mark.kind === 'code') {
      open.body.push(lines[i]);
    } else if (mark.kind === 'fence') {
      blocks.push({ ...open, last: i });
      open = null;
    }
  });
  if (open !== null) blocks.push(open);
  return blocks.map(({ first, last, body, info }) => {
    const inside = body.join('\n');
    const letters = (inside.match(/\p{L}/gu) ?? []).length;
    const hangul = (inside.match(/[가-힣]/gu) ?? []).length;
    const output = OUTPUT_FENCES.includes(info) || OUTPUT_LINE.test(inside);
    return { first, last, info, body: inside, output, prose: PROSE_FENCES.includes(info) && !output && hangul >= 20 && hangul * 2 >= letters };
  });
}

/* 코드 블록만 공백으로 바꾸고 인라인 코드는 그대로 둡니다. */
export function stripFences(text) {
  const lines = text.split('\n');
  const marks = fenceLines(lines);
  return lines.map((line, i) => (marks[i].kind === 'text' ? line : blank(line))).join('\n');
}

/* 사용자가 복사해 쓸 글을 담은 코드 블록의 여닫는 줄을 공백으로 바꿔 안쪽 글을 본문처럼 만듭니다. 글자 위치는 원문과 같습니다. */
export function unwrapProse(text) {
  const marks = new Set(fencedBlocks(text).filter((block) => block.prose).flatMap(({ first, last }) => [first, last]));
  return text.split('\n').map((line, i) => (marks.has(i) ? blank(line) : line)).join('\n');
}

/* 본문과 사용자가 복사해 쓸 글만 남기고 나머지 코드를 공백으로 바꿉니다. */
export const proseOf = (text) => stripCode(unwrapProse(text));

/* `<!-- marker -->` 줄과 `<!-- /marker -->` 줄 사이를 공백으로 바꿉니다. 닫는 줄이 없으면 여는 줄 뒤를 그대로 둡니다. */
export function blankQuoteRegions(text, marker) {
  if (!marker) return text;
  const open = new RegExp(`^\\s*<!--\\s*${escapeRe(marker)}\\s*-->\\s*$`);
  const close = new RegExp(`^\\s*<!--\\s*/${escapeRe(marker)}\\s*-->\\s*$`);
  const lines = text.split('\n');
  const quoted = new Set();
  let start = -1;
  lines.forEach((line, i) => {
    if (start === -1) {
      if (open.test(line)) start = i;
      return;
    }
    if (!close.test(line)) return;
    for (let j = start + 1; j < i; j += 1) quoted.add(j);
    start = -1;
  });
  return lines.map((line, i) => (quoted.has(i) ? blank(line) : line)).join('\n');
}

/* {@link stripCode}와 달리 코드 블록 안쪽만 남깁니다. `skip`이 true를 돌려주는 코드 블록은 공백으로 바꿉니다. */
export function onlyFenced(text, skip = () => false) {
  const blocks = fencedBlocks(text).filter((block) => !skip(block));
  return text.split('\n').map((line, i) => (blocks.some(({ first, last }) => first < i && i < last) ? line : blank(line))).join('\n');
}

/* Markdown link 주소, HTML tag, URL, `/`, `./`, `../`, `~/`로 시작하는 경로, 영문이 섞인 경로, 확장자가 붙은 파일 이름입니다. */
const ADDRESSES = [
  /\]\([^)\n]*\)/gu,
  /<[^>\n]*>/gu,
  /[a-z][a-z0-9+.-]*:\/\/[^\s)>\]"'`]+/giu,
  /(?<![^\s"'`()<>])(?:~|\.{0,2})\/[^\s"'`()<>]+/gu,
  /[^\s"'`()<>]*[A-Za-z][^\s"'`()<>]*\/[^\s"'`()<>]*|[^\s"'`()<>]*\/[^\s"'`()<>]*[A-Za-z][^\s"'`()<>]*/gu,
  /[^\s"'`()<>]+\.[A-Za-z][A-Za-z0-9]{0,7}(?![A-Za-z0-9])/gu,
];

/* 주소와 경로를 공백으로 바꿉니다. 글자 위치는 원문과 같습니다. */
export function maskAddresses(text) {
  return ADDRESSES.reduce((out, re) => out.replace(re, blank), text);
}

/* 글자나 숫자 없이 부호만 늘어놓은 줄인지 봅니다. */
function isDecorationLine(trimmed) {
  return trimmed.length >= 3 && !/[\p{L}\p{N}]/u.test(trimmed);
}

/* 책과 논문의 제목을 적는 `「」`와 `『』` 안을 공백으로 바꿉니다. */
export function maskTitles(text) {
  return text.replace(/[「『][^」』\n]*[」』]/g, blank);
}

/* 따옴표 안을 공백으로 바꿉니다. 작은따옴표는 `don't`처럼 영어에도 쓰므로 안에 한글이 있을 때만 바꿉니다. */
export function stripQuoted(text) {
  return maskTitles(text)
    .replace(/"[^"\n]*"/g, blank)
    .replace(/“[^”\n]*”/g, blank)
    .replace(/'[^'\n]*'|‘[^’\n]*’/g, (m) => (HANGUL_SYLLABLE.test(m) ? blank(m) : m));
}

/* 따옴표와 괄호 안, 숫자 사이의 쉼표를 지우고 문장에 직접 쓴 쉼표만 남깁니다. */
export function maskCommaAsides(text) {
  const commasToSpace = (piece) => piece.replace(/,/g, ' ');
  const quoted = text
    .replace(/"[^"\n]*"/g, commasToSpace)
    .replace(/“[^”\n]*”/g, commasToSpace)
    .replace(/[「『][^」』\n]*[」』]/g, commasToSpace)
    .replace(/'[^'\n]*'|‘[^’\n]*’/g, (m) => (HANGUL_SYLLABLE.test(m) ? commasToSpace(m) : m));
  let depth = 0;
  let out = '';
  for (const ch of quoted) {
    if (ch === '(' || ch === '（') depth += 1;
    else if (ch === ')' || ch === '）') depth = Math.max(0, depth - 1);
    out += ch === ',' && depth > 0 ? ' ' : ch;
  }
  return out.replace(/(\d),(?=\d)/gu, '$1 ');
}

/* 끝에 붙은 표시와 부호를 떼고 주어진 어미 가운데 하나로 끝나는지 봅니다. */
export function endsWithAny(text, endings) {
  /* 괄호를 떼기 전에는 닫는 괄호를 지우면 안 됩니다. */
  const withoutTail = text
    .trim()
    .replace(/[*_`\]}"'’”.!?\s]+$/u, '')
    .replace(/\([^()]*\)$/u, '');
  const tail = withoutTail.replace(/[*_`)\]}"'’”.!?\s]+$/u, '').trim();
  return endings.some((ending) => tail.endsWith(ending));
}

export function isKoreanProse(sentence, finalEndings, minRatio) {
  const bare = sentence.replace(/\s+/g, '');
  if (bare.length === 0) return false;
  if (hangulLength(sentence) / bare.length < minRatio) return false;
  if (finalEndings.length === 0) return true;
  /* 물음표와 느낌표로 끝나는 것도 문장입니다. */
  if (/[가-힣][?!][)\]"'’”*_`\s]*$/u.test(sentence.trim())) return true;
  return endsWithAny(sentence, finalEndings);
}

/* 각각 한 문장으로 볼 조각들입니다. */
export function sentencesOf(text) {
  const out = [];
  const push = (piece, at) => {
    /* 굵게 표시한 강조를 닫는 기호가 마침표 뒤에 올 수 있습니다. */
    for (const part of piece.split(/(?<=[.!?]\*{0,2})\s+/)) {
      if (part.trim().length > 0) out.push({ text: part, index: at });
      at += part.length + 1;
    }
  };

  let start = -1;
  let offset = 0;
  const flush = (end) => {
    if (start >= 0) push(text.slice(start, end).replace(/\n/g, ' '), start);
    start = -1;
  };
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    const solo = /^[|#>]/.test(trimmed);
    const decoration = isDecorationLine(trimmed);
    if (trimmed.length === 0 || solo || decoration || LIST_MARK.test(line)) {
      flush(offset === 0 ? 0 : offset - 1);
    }
    if (trimmed.length > 0) {
      if (/^\|/.test(trimmed)) {
        let at = offset;
        for (const cell of line.split('|')) {
          push(cell, at);
          at += cell.length + 1;
        }
      } else if (!/^#/.test(trimmed) && !decoration) {
        if (start < 0) start = offset;
      }
    }
    offset += line.length + 1;
  }
  flush(text.length);
  return out;
}

/* 강조 개수처럼 문단이나 항목 단위로 계산하는 규칙이 쓰는 단위입니다. */
export function unitsOf(text) {
  const out = [];
  let buffer = [];
  let start = 1;
  const flush = () => {
    if (buffer.length > 0) out.push({ text: buffer.join('\n'), line: start });
    buffer = [];
  };
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const n = i + 1;
    if (line.trim().length === 0 || line.trim() === '>' || /^\s*#/.test(line)) {
      flush();
      continue;
    }
    if (/^\s*\|/.test(line)) {
      flush();
      out.push({ text: line, line: n });
      continue;
    }
    if (LIST_MARK.test(line)) {
      flush();
      start = n;
      buffer = [line];
      continue;
    }
    if (buffer.length === 0) start = n;
    buffer.push(line);
  }
  flush();
  return out;
}

/* 어절 수입니다. */
export function wordCount(segment) {
  return segment
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
}

/* 공백을 뺀 글자 수입니다. */
export function proseLength(text) {
  return text.replace(/\s+/g, '').length;
}

/* 한글 음절 수입니다. */
export function hangulLength(text) {
  return (text.match(/[가-힣]/gu) ?? []).length;
}

/* 밀도가 한도를 넘었는지 봅니다. 밀도를 확인하는 규칙이 함께 씁니다. */
export function overDensity(count, size, limit, rules) {
  if (limit <= 0 || size <= 0) return null;
  if (count < rules.densityRuleFloor) return null;
  const density = (count / size) * 1000;
  const required = limit * (1 + rules.densityMargin / Math.sqrt(count));
  return density > required ? density : null;
}

/* 어미가 나타나는 위치를 모두 찾습니다. 어미를 찾을 때 앞 글자가 한글 음절인지는 따지지 않으므로 `안 해요`의 `해요`와 `API예요`의 `예요`도 찾습니다. 다만 앞 글자가 한글 음절이면 그 음절도 함께 돌려줍니다. */
export function findAllEndings(text, ending, exemptWords = []) {
  const re = new RegExp(`[\\uAC00-\\uD7A3]?${escapeRe(ending)}(?=[\\s.!?,()\\]（"'\`\\n]|$)`, 'gu');
  const out = [];
  for (const candidate of text.matchAll(re)) {
    const end = candidate.index + candidate[0].length;
    const exempt = exemptWords.some(
      (word) => end >= word.length && text.slice(end - word.length, end) === word,
    );
    if (!exempt) out.push(candidate);
  }
  return out;
}

/* {@link findAllEndings}에서 첫 위치만 필요할 때 씁니다. */
export function findEnding(text, ending, exemptWords = []) {
  return findAllEndings(text, ending, exemptWords)[0] ?? null;
}

/* 문장이나 목록 항목, 문단이 끝나는 자리입니다. */
const BREAK = /[.!?]["'”’)\]*_]*\s|\n\s*(?:\n|[-*+]\s|\d+[.)]\s)/u;

/* 한 문장에서 서로 가까이 붙어 나열을 이루는 위치를 뺍니다. 문장이 다르면 가까이 있어도 나열로 보지 않습니다. */
export function withoutEnumerations(hits, text, window = 36) {
  const joined = (a, b) => Math.abs(a.index - b.index) <= window && !BREAK.test(text.slice(Math.min(a.index, b.index), Math.max(a.index, b.index)));
  return hits.filter((m) => !hits.some((other) => other !== m && joined(m, other)));
}
