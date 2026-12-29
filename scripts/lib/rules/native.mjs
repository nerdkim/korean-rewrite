/* `나다`, `견주다`, `나쁘다`, `손보다`처럼 격식 있는 문어체에서 다른 말로 수정할 고유어 동사와 형용사를 찾는 규칙입니다. */
import { verbHead, verbSource } from '../conjugate.mjs';
import { escapeRe, lazy, lineOf, stripQuoted } from '../text.mjs';
import { advise } from './translationese.mjs';

/* 항목 앞에 붙이는 표시입니다. 이 표시를 붙인 항목은 `native-verb-subjects`에 적은 사건 낱말이 주어일 때만 잡습니다. */
const SUBJECT_PREFIX = '@subject:';

/* 사건 낱말 뒤에 붙어 그 낱말을 주어로 만드는 조사 `이`, `가`, `은`, `는`, `도`입니다. */
const SUBJECT_PARTICLE = '(?:이|가|은|는|도)';

/* 낱말과 조사 사이에 넣은 괄호 설명입니다. `오류(timeout)가`처럼 씁니다. */
const PAREN_NOTE = '(?:[ \\t]*\\([^()\\n]{0,80}\\))?';

/* 사건 낱말과 동사 사이에 낄 수 있는 어절 수의 상한입니다. 동사까지 합쳐 사건 낱말 뒤의 어절을 11개까지 봅니다. */
const MAX_GAP = 10;

/* 어절 앞뒤에서 떼는 부호입니다. 괄호, 따옴표, 굵은 글씨 표시, 문장 부호가 여기에 듭니다. */
const LEAD = /^[(\[{"'“‘*_~]+/u;
const TRAIL = /[)\]}"'”’*_~.,;:!?…]+$/u;

/* 줄 앞의 목록, 제목, 인용, 표 표시입니다. 다음 줄이 이 표시로 시작하면 문장이 끝났다고 봅니다. */
const LINE_MARKER = /^(?:[-*+>#|]|\d+[.)])/u;

/* 절을 끝내는 연결 어미입니다. */
const CLAUSE_ENDING = /(?:고|며|면|데|니|니까|므로|도록|거나|든지|든가|다가|자마자|느라|지만|면서)$/u;

/* `-아서`, `-어서`의 `서` 앞 음절 모음 번호입니다(ㅏ, ㅐ, ㅓ, ㅕ, ㅘ, ㅙ, ㅚ, ㅝ, ㅞ). 앞 음절에 받침이 없고 그 모음이 이 가운데 하나일 때만 연결 어미로 봅니다. 그래서 `보고서`, `문서`, `에서`는 연결 어미로 보지 않습니다. */
const ASEO_VOWELS = new Set([0, 1, 4, 6, 9, 10, 11, 14, 15]);

/* `이`나 `가`로 끝나도 주어로 보지 않는 어절입니다. `많이`, `같이`, `없이` 같은 부사와 `-다가`로 끝나는 어절이 여기에 듭니다. */
const NOT_SUBJECT = /(?:없이|같이|다가)$|^(?:많이|깊이|높이|굳이|일찍이|번번이|일일이|틈틈이|곰곰이|깨끗이)$/u;

/* 활용형 목록을 읽습니다. 끝에 `-`를 붙인 꼴은 그 글자로 시작하는 어절을 모두 잡고, 붙이지 않은 꼴은 어절이 그 꼴과 같을 때만 잡습니다. 다만, `verbs`가 true이면 `손보다`처럼 한 낱말로 적은 동사의 활용형도 잡습니다. */
function formsOf(list, verbs = false) {
  return list
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      if (part.endsWith('-')) return { text: part.slice(0, -1).trim(), prefix: true };
      const head = verbs && !part.includes(' ') ? verbHead(part) : null;
      return head === null ? { text: part, prefix: false } : { text: part, head, verb: lazy(() => new RegExp(`^${verbSource(part)}`, 'u')) };
    })
    .filter((form) => form.text.length > 0);
}

/* 어절 앞뒤의 부호를 뗍니다. */
const bare = (word) => word.replace(LEAD, '').replace(TRAIL, '');

/* 부호를 뗀 어절이 활용형 가운데 하나와 맞는지 봅니다. */
const matches = (body, forms) => forms.some((form) => (form.verb !== undefined ? body.startsWith(form.head) && form.verb().test(body) : form.prefix ? body.startsWith(form.text) : body === form.text));

/* 어절 끝에 문장이나 절을 끊는 부호가 있거나 어절에 표 칸 구분 기호가 있는지 봅니다. */
const hasStop = (word) => /[.,;:!?…]/u.test(TRAIL.exec(word)?.[0] ?? '') || word.includes('|');

/* 어절 끝의 한글 부분을 돌려줍니다. */
const tail = (word) => /[가-힣]+$/u.exec(bare(word))?.[0] ?? '';

/* 어절이 다른 주어인지 봅니다. 받침 있는 음절 뒤의 `가`(`큰가`, `언젠가`)와 받침 없는 음절 뒤의 `이`(`가까이`)는 조사가 아니므로 주어로 보지 않습니다. 관형사 `이`처럼 홀로 쓴 `이`, `가`도 주어로 보지 않습니다. */
export function isSubject(word) {
  const body = bare(word);
  if (body === '이' || body === '가') return false;
  const hangul = tail(word);
  if (!/[이가]$/u.test(hangul) || NOT_SUBJECT.test(hangul)) return false;
  if (hangul.length < 2) return true;
  const code = hangul.charCodeAt(hangul.length - 2) - 0xac00;
  const batchim = code % 28 !== 0;
  return hangul.endsWith('이') ? batchim : !batchim;
}

/* 어절이 받침 없이 ㅏ나 ㅓ 계열 모음으로 끝나는 음절 뒤에 정해 둔 글자가 붙은 꼴로 끝나는지 봅니다. `-아서`, `-어서`, `-아도`, `-어도`를 가려낼 때 씁니다. */
function afterAeo(hangul, ending) {
  if (hangul.length < 2 || !hangul.endsWith(ending)) return false;
  const code = hangul.charCodeAt(hangul.length - 2) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 === 0 && ASEO_VOWELS.has(Math.floor(code / 28) % 21);
}

/* 어절이 절을 끝내는 연결 어미로 끝나는지 봅니다. */
function isClauseEnd(word) {
  const hangul = tail(word);
  return hangul.length > 0 && (afterAeo(hangul, '서') || CLAUSE_ENDING.test(hangul));
}

/* `때문에`, `-아도`, `-어도`처럼 다른 주어의 절만 끝내는 꼴인지 봅니다. 사건 낱말의 절은 이 꼴에서 끝났다고 보지 않습니다. `적어도` 같은 부사가 있기 때문입니다. */
function closesOther(word) {
  const hangul = tail(word);
  return hangul.endsWith('때문에') || afterAeo(hangul, '도');
}

/* `term-exempt`에 적은 구절이 차지하는 구간을 구합니다. */
function exemptSpans(text, phrases) {
  const spans = [];
  for (const phrase of phrases ?? []) {
    if (phrase.length === 0) continue;
    for (let at = text.indexOf(phrase); at !== -1; at = text.indexOf(phrase, at + 1)) spans.push([at, at + phrase.length]);
  }
  return spans;
}

/* 어절 사이의 공백과 어절을 차례로 읽는 정규 표현식입니다. */
const SPACE = /[ \t\n]+/uy;
const WORD = /[^ \t\n]+/uy;

/* 규칙 문서의 목록 키 값을 활용형 목록과 같은 형식으로 읽습니다. 끝에 `-`를 붙인 항목은 그 글자로 시작하는 어절을 모두 가리킵니다. */
const listForms = (list) => formsOf((list ?? []).join('|'));

/*
 * 명사와 형태가 같은 활용형이 이 자리에서 동사인지 봅니다.
 * `날`은 `오류가 날 수 있습니다`에서는 `나다`의 활용형이고 `오류가 다음 날 다시 발생했습니다`에서는 명사입니다.
 * 동사 `날` 뒤에는 `수`, `때`, `것` 같은 말이 오므로 뒤 어절이 `boundNouns`에 있을 때만 동사로 봅니다.
 * `nounForms`와 `boundNouns` 가운데 하나라도 비어 있으면 늘 동사로 봅니다.
 */
function verbHere(text, word, end, nounForms, boundNouns) {
  if (nounForms.length === 0 || boundNouns.length === 0 || !matches(bare(word), nounForms)) return true;
  SPACE.lastIndex = end;
  const space = SPACE.exec(text);
  if (space === null || /\n[ \t]*\n/u.test(space[0])) return false;
  WORD.lastIndex = SPACE.lastIndex;
  const next = WORD.exec(text);
  if (next === null || (space[0].includes('\n') && LINE_MARKER.test(next[0]))) return false;
  return matches(bare(next[0]), boundNouns);
}

/* `@subject:` 항목을 찾습니다. 사건 낱말 뒤 어절을 하나씩 보며 절이 끝나지 않은 다른 주어가 몇 개인지 계산하고, 그 수가 0일 때 나온 활용형만 잡습니다. 다른 주어 없이 연결 어미로 끝나는 어절이 나오면 멈춥니다. `nounForms`에 든 활용형은 `verbHere`가 동사로 본 자리에서만 잡습니다. */
function subjectHits(text, nouns, forms, nounForms, boundNouns) {
  if (nouns.length === 0) return [];
  const alternatives = [...nouns].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  const subject = new RegExp(`(?<![가-힣])(?:${alternatives})${PAREN_NOTE}${SUBJECT_PARTICLE}(?=[ \\t\\n])`, 'gu');
  const hits = [];
  for (const m of text.matchAll(subject)) {
    let at = m.index + m[0].length;
    let depth = 0;
    for (let gap = 0; gap <= MAX_GAP; gap += 1) {
      SPACE.lastIndex = at;
      const space = SPACE.exec(text);
      if (space === null || /\n[ \t]*\n/u.test(space[0])) break;
      WORD.lastIndex = SPACE.lastIndex;
      const word = WORD.exec(text);
      if (word === null) break;
      if (space[0].includes('\n') && LINE_MARKER.test(word[0])) break;
      at = word.index + word[0].length;
      if (matches(bare(word[0]), forms) && verbHere(text, word[0], at, nounForms, boundNouns)) {
        if (depth === 0) {
          hits.push({ index: m.index, at: word.index, end: word.index + bare(word[0]).length + (LEAD.exec(word[0])?.[0].length ?? 0) });
          break;
        }
        if (isClauseEnd(word[0]) || closesOther(word[0])) depth -= 1;
        if (hasStop(word[0])) break;
        continue;
      }
      if (hasStop(word[0])) break;
      if (isSubject(word[0])) depth += 1;
      else if (isClauseEnd(word[0])) {
        if (depth === 0) break;
        depth -= 1;
      } else if (depth > 0 && closesOther(word[0])) depth -= 1;
    }
  }
  return hits;
}

/* `@subject:`를 붙이지 않은 항목을 글 어디에서나 찾습니다. 앞에 한글이 붙은 자리는 다른 낱말의 일부로 봅니다. */
function wordHits(text, forms) {
  const hits = [];
  for (const m of text.matchAll(/(?<![가-힣])[가-힣]+/gu)) {
    if (matches(m[0], forms)) hits.push({ index: m.index, at: m.index, end: m.index + m[0].length });
  }
  return hits;
}

/* 검사 결과에 표시할 구절의 최대 글자 수입니다. */
const MAX_SHOWN = 40;

/* 보여 줄 구절을 따옴표로 감싸고 길면 자릅니다. */
const shown = (phrase) => JSON.stringify(phrase.length > MAX_SHOWN ? `${phrase.slice(0, MAX_SHOWN)}…` : phrase);

/* 표의 항목마다 활용형 목록을 읽은 결과입니다. 규칙 문서를 읽은 뒤에는 표가 달라지지 않으므로 같은 표는 한 번만 읽습니다. */
const parsed = new WeakMap();
function entriesOf(table) {
  if (!parsed.has(table)) {
    parsed.set(table, [...table].map(([key, right]) => {
      const subject = key.startsWith(SUBJECT_PREFIX);
      return { subject, right, forms: formsOf(subject ? key.slice(SUBJECT_PREFIX.length) : key, !subject) };
    }).filter(({ forms }) => forms.length > 0));
  }
  return parsed.get(table);
}

/* 따옴표 안은 보지 않습니다. 활용형이 `term-exempt` 구절 안에서 시작하면 잡지 않습니다. 같은 자리는 한 번만 보고합니다. */
export function nativeVerbViolations(text, rules) {
  const table = rules.nativeVerbs ?? new Map();
  if (table.size === 0) return [];
  const plain = stripQuoted(text);
  const spans = exemptSpans(plain, rules.termExempt);
  /* 구절에는 `어깨를 견주`처럼 앞부분만 적으므로 뒤에 어떤 어미가 붙어도 구절 안에서 시작한 활용형은 뺍니다. */
  const outside = (hit) => !spans.some(([from, to]) => from <= hit.at && hit.at < to);
  const nounForms = listForms(rules.nativeVerbNounForms);
  const boundNouns = listForms(rules.nativeVerbBoundNouns);
  const out = [];
  const seen = new Set();
  for (const { subject, right, forms } of entriesOf(table)) {
    const hits = subject ? subjectHits(plain, rules.nativeVerbSubjects ?? [], forms, nounForms, boundNouns) : wordHits(plain, forms);
    for (const hit of hits.filter(outside)) {
      if (seen.has(hit.at)) continue;
      seen.add(hit.at);
      const phrase = plain.slice(hit.index, hit.end).replace(/\s+/gu, ' ');
      out.push({
        rule: 'native-verb',
        detail: subject
          ? `사건이나 현상이 일어난 일을 ${shown(phrase)}처럼 썼습니다.${advise(right)}`
          : `격식 있는 문어체에서 다른 말로 수정할 동사나 형용사를 썼습니다: ${shown(phrase)}.${advise(right)}`,
        line: lineOf(text, hit.at),
      });
    }
  }
  out.sort((a, b) => a.line - b.line);
  return out;
}
