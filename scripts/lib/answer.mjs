/* 화면에 표시하기 전의 답변에서 낱말을 바꾸고, 검사기가 문제를 찾으면 Claude에게 보낼 수정 prompt를 만듭니다. 수정한 글이 초안의 사실을 지켰는지도 확인합니다. */
import { answerOptions, autoReplace, blockingViolations, checkText } from './check.mjs';
import { mentions } from './replace.mjs';
import { fencedBlocks, proseOf, sentencesOf, stripFences, unwrapProse } from './text.mjs';
import { hangulCount } from './skill.mjs';

/* 검사기가 찾은 문제를 수정하게 하는 prompt입니다. */
export const REWRITE_PROMPT = [
  '방금 작성하던 답변의 일부입니다. 아직 사용자에게 표시하지 않았습니다.',
  '',
  '<draft>',
  '{draft}',
  '</draft>',
  '',
  '검사기가 이 부분에서 다음 문제를 찾았습니다.',
  '',
  '{problems}',
  '',
  '도구를 사용하지 말고 검사기가 문제를 찾은 문장만 수정하십시오. 나머지 문장은 한 글자도 변경하지 마십시오. 수정하지 않은 문장까지 포함해 `<draft>`에 든 글 전체를 `<answer>`와 `</answer>` 사이에 쓰고 다른 말은 쓰지 마십시오. 문맥에 맞는 표현이어서 수정할 필요가 없으면 `<answer>same</answer>`만 쓰십시오.',
  '',
  '- 보고서와 검토 의견에 쓴 일상어는 그 분야의 계약서, 법령, 공문에 나오는 용어로 변경하십시오. 예를 들면 `배상할 돈`은 `손해배상금`으로 씁니다.',
  '- 이름표 뒤에 이어 쓴 문장과 문장 속 계산식은 결론부터 문장으로 서술하십시오.',
  '- 이름표나 문장 뒤에 콜론을 쓰지 마십시오. `**검증:** 통과`는 `검증을 통과하였습니다.`처럼 이름표에 든 말을 넣은 문장으로 쓰고, 여러 항목을 같은 기준으로 비교할 때만 표로 정리하십시오.',
  '- 수치가 많은 문장에서는 결론에 필요하지 않은 수치를 삭제하십시오. 모두 필요하면 두 문장으로 나누고, 같은 기준으로 비교하는 수치는 표로 정리하십시오.',
  '- 괄호 안의 나열은 필요하면 문장이나 목록으로 쓰고, 필요하지 않으면 건수만 쓰십시오.',
  '- 습관처럼 붙인 인사와 묻지 않은 제안은 삭제하십시오. 이 부분이 모두 그런 문장이면 `<answer></answer>`만 쓰십시오.',
  '',
  '다음 내용은 반드시 지키십시오.',
  '',
  '- 초안에 없는 사실, 수치, 의견을 추가하지 마십시오.',
  '- 실패한 결과, 완료하지 못한 일, 확인하지 못한 내용, 사용자가 해야 할 일은 삭제하지 마십시오.',
  '- 코드 블록, 명령, 경로, 인용문은 한 글자도 변경하지 말고 초안의 URL은 모두 남기십시오.',
  '- `deploy`, `index`처럼 초안에 영어로 쓴 IT 용어를 한글이나 번역어로 변경하지 마십시오.',
  '- 부정, 조건, 가능성, 시제를 변경하지 마십시오.',
].join('\n');

const MAX_PROBLEMS = 8;

/* 빈 줄로 끝난 문단입니다. 뒤에 문단이 더 있으므로 답변의 마지막 문단이 아닙니다. */
const FOLLOWED = /\n[^\S\n]*\n\s*$/u;

/* 답변에서 수정하게 할 문제를 찾습니다. 오류는 모두 고르고, 경고는 `answer-rewrite-rules`에 든 규칙의 경고만 고릅니다. 사용자가 복사해 쓸 글을 담은 코드 블록에서는 경고를 본문과 같은 규칙으로 찾고, 오류는 검사기가 코드 블록에 적용하는 규칙으로만 찾습니다. */
export function answerProblems(text, rules, request = '', recent = request) {
  const wanted = new Set(rules.answerRewriteRules ?? []);
  const options = answerOptions(request, rules, recent);
  return [
    ...blockingViolations(checkText(text, rules, 'chat', options)),
    ...checkText(unwrapProse(text), rules, 'chat', options).filter((v) => v.severity === 'warning' && wanted.has(v.rule)),
  ];
}

/* 사용자가 글을 붙여 넣고 다듬거나 번역해 달라고 한 것으로 볼 요청의 최소 글자 수입니다. */
const PASTED_TEXT_CHARS = 200;

/* 사용자가 글을 붙여 넣고 다듬거나 번역해 달라고 한 요청인지 봅니다. 이런 요청의 답변은 사용자의 글이므로 낱말만 바꾸고 Claude에게 수정하게 하지 않습니다. */
const editsPastedText = (request, rules) => request.length >= PASTED_TEXT_CHARS && mentions(request, rules.wordingRequests);

/*
 * 표시하기 전의 글을 받아 정해진 낱말을 바꾼 글과 Claude에게 보낼 수정 prompt를 돌려줍니다. 검사기가 문제를 찾지 못했거나 수정하게 하지 않는 글이면 `prompt`는 null입니다.
 * `before`는 같은 답변에서 이미 표시한 앞부분이고, `recent`는 이번 요청을 포함한 최근 요청입니다. `final`이 false이면 도구를 호출하기 전에 쓴 진행 보고로 보고 낱말만 바꿉니다.
 */
export function prepareAnswer({ text, before = '', request = '', recent = request, final = true }, rules) {
  if (typeof text !== 'string' || rules.answerGate === 'off') return { text, prompt: null };
  const replaced = autoReplace(text, rules, 'chat', { request, context: before }).text;
  if (!final || rules.answerGate !== 'rewrite' || editsPastedText(request, rules)) return { text: replaced, prompt: null };
  if (hangulCount(proseOf(replaced)) > rules.answerRewriteMaxHangul) return { text: replaced, prompt: null };
  /* 묻지 않은 제안은 답변의 마지막 문단에서만 찾습니다. */
  const problems = answerProblems(replaced, rules, request, recent).filter((v) => v.rule !== 'offer' || !FOLLOWED.test(text));
  if (problems.length === 0) return { text: replaced, prompt: null };
  const found = problems.slice(0, MAX_PROBLEMS).map((v) => `- ${v.detail}`).join('\n');
  return { text: replaced, prompt: REWRITE_PROMPT.replace('{draft}', () => replaced.trim()).replace('{problems}', () => found) };
}

/* 수치입니다. 통화 기호, 숫자, `만`과 `억` 같은 큰 단위, 금액이나 시간의 단위를 차례로 나눠 찾습니다. */
const NUMBER = /([$₩€£¥]?)(\d+(?:,\d{3})*(?:\.\d+)?)\s?([천만억])?\s?(원|달러|초|분(?!기)|시간|일|주|개월|달|년)?/gu;
const SCALES = { 천: 1e3, 만: 1e4, 억: 1e8 };

const numbersIn = (text) => [...text.matchAll(NUMBER)].map((m) => ({
  value: Number(m[2].replaceAll(',', '')) * (SCALES[m[3]] ?? 1),
  kind: m[1] !== '' || m[4] === '원' || m[4] === '달러' ? 'money' : m[4] === undefined ? null : 'time',
  near: text.slice(Math.max(0, m.index - 4), m.index),
}));

const COUNT_WORDS = [['하나', '한 '], ['둘', '두 '], ['셋', '세 '], ['넷', '네 '], ['다섯'], ['여섯'], ['일곱'], ['여덟'], ['아홉'], ['열 ']];

/* 시간의 단위나 비용을 계산한 기간을 바꾼 값을 비교할 때 쓰는 환산값입니다. */
const UNIT_RATIOS = [7, 12, 24, 30, 60, 365];

const close = (a, b) => Math.abs(a - b) <= Math.abs(b) * 0.05;

/* 수정한 답변의 수치가 초안에서 나온 값인지 봅니다. 초안에 있는 값, `약`을 붙여 어림한 값, 초안에 한글로 적은 수, 초안에서 나열한 항목의 개수만 인정합니다. 단위를 바꾼 값은 `약`을 붙였고 둘 다 시간이거나 둘 다 금액일 때만 인정합니다. */
function numberFrom({ value, kind, near }, draft, known) {
  if (known.some((n) => n.value === value)) return true;
  const converted = (n) => kind !== null && kind === n.kind && UNIT_RATIOS.some((r) => close(value * r, n.value) || close(value, n.value * r));
  if (/약\s*$/u.test(near) && known.some((n) => close(value, n.value) || converted(n))) return true;
  if (!Number.isInteger(value) || value < 1 || value > 10) return false;
  if (COUNT_WORDS[value - 1].some((word) => draft.includes(word))) return true;
  const listed = [...draft.matchAll(/\(([^()\n]+)\)/gu)].map((m) => m[1].split(/,\s*/u).length);
  const bullets = draft.split('\n').filter((line) => /^\s*(?:[-*•]|\d+[.)])\s/u.test(line)).length;
  return listed.includes(value) || bullets === value;
}

const codeBlocks = (text) => fencedBlocks(text).filter((block) => !block.prose).map((block) => block.body);
const codeSpans = (text) => [...stripFences(text).matchAll(/`([^`\n]+)`/gu)].map((m) => m[1]);
const urls = (text) => [...text.matchAll(/https?:\/\/[^\s)<>\]"'`]+/gu)].map((m) => m[0].replace(/[.,;:]+$/u, ''));

/* 실패하거나 끝내지 못한 일을 알리는 말입니다. 데이터를 변경하지 않았다는 말처럼 당연히 지킨 조건은 넣지 않습니다. */
const UNFINISHED = /실패|못했|못하|못합|못한|오류|미완|보류|중단|누락|건너뛰|아직[^.\n]{0,30}(?:않|못|없)|(?:실행|확인|완료|적용|반영|검증|측정|조사|test|deploy|commit|push|merge)(?:하지|되지)(?:는|도)? ?않/u;

/* 확인할 일이 남았다고 알리는 말입니다. */
const TO_CHECK = /확인이 필요|확인해야|확인해 주|확인하시|확인 필요/u;

/* 사용자에게 묻거나 요청하는 말입니다. */
const ASKING = /\?|습니까|주십시오|주세요|바랍니다/u;

/* 수정한 답변이 초안의 사실을 바꿨으면 이유를 돌려주고, 지켰으면 null을 돌려줍니다. `required`는 초안에서 삭제해도 되는 인사와 제안을 뺀 글입니다. */
export function changedFacts(draft, next, required = proseOf(draft)) {
  const known = numbersIn(draft);
  for (const number of numbersIn(next)) {
    if (!numberFrom(number, draft, known)) return `초안에 없는 수치가 있습니다: ${number.value}`;
  }
  const [blocksBefore, blocksAfter] = [codeBlocks(draft), codeBlocks(next)];
  if (blocksBefore.length !== blocksAfter.length || blocksBefore.some((block) => !blocksAfter.includes(block))) return '코드 블록이 달라졌습니다.';
  if (fencedBlocks(draft).length !== fencedBlocks(next).length) return '복사해 쓸 글을 담은 코드 블록이 달라졌습니다.';
  const span = codeSpans(next).find((code) => !draft.includes(code));
  if (span !== undefined) return `초안에 없는 코드가 있습니다: ${span}`;
  const [before, after] = [new Set(urls(draft)), new Set(urls(next))];
  if ([...before].some((url) => !after.has(url)) || [...after].some((url) => !before.has(url))) return 'URL이 달라졌습니다.';
  if (UNFINISHED.test(required) && !UNFINISHED.test(proseOf(next))) return '실패하거나 끝내지 못한 일이 빠졌습니다.';
  if (TO_CHECK.test(required) && !/확인/u.test(proseOf(next))) return '확인할 일이 빠졌습니다.';
  if (ASKING.test(required) && !ASKING.test(proseOf(next))) return '사용자에게 묻거나 요청한 내용이 빠졌습니다.';
  return null;
}

/* IT 용어를 한글 음차나 번역어로 쓴 곳을 알리는 규칙입니다. */
const KOREAN_TERMS = new Set(['transliteration', 'ambiguous-transliteration', 'loose-translation']);

/* 통째로 삭제해도 되는 문장을 알리는 규칙입니다. */
const DELETABLE = new Set(['filler', 'offer']);

/* 습관처럼 붙인 인사와 묻지 않은 제안을 뺀 글입니다. */
function withoutDeletable(draft, problemsIn) {
  const deletable = (found) => found.length > 0 && found.every((v) => DELETABLE.has(v.rule));
  return sentencesOf(proseOf(draft)).map(({ text }) => text).filter((text) => !deletable(problemsIn(text))).join('\n');
}

/* 문장에 든 낱말입니다. 조사와 어미가 달라져도 같은 낱말로 볼 수 있도록 한글 낱말은 앞 두 글자만 씁니다. */
const wordsOf = (sentence) => (sentence.match(/[가-힣]{2,}|[A-Za-z][\w.-]*|\d[\d,.]*/gu) ?? []).map((word) => (/^[가-힣]/u.test(word) ? word.slice(0, 2) : word));

/* 수정한 글에서 사라진 내용이 있으면 이유를 돌려줍니다. 인라인 코드와, 검사기가 문제를 찾지 않은 문장이 남아 있는지 봅니다. 낱말의 절반 이상이 남아 있으면 다른 문장과 합친 것으로 봅니다. 이름표 문단은 문단 전체를 다시 쓰게 하므로 확인하지 않습니다. */
function lostContent(draft, next, problemsIn) {
  if (problemsIn(draft).some((v) => v.rule === 'label-paragraph')) return null;
  const code = codeSpans(draft).find((span) => !next.includes(span));
  if (code !== undefined) return `초안에 있던 코드가 사라졌습니다: ${code}`;
  const lost = sentencesOf(proseOf(draft)).find(({ text }) => {
    const words = wordsOf(text);
    return words.length >= 2 && words.filter((word) => next.includes(word)).length * 2 < words.length && problemsIn(text).length === 0;
  });
  return lost === undefined ? null : `문제가 없던 문장이 사라졌습니다: ${lost.text.trim()}`;
}

/* Claude가 수정한 글을 확인해 표시할 글을 돌려줍니다. 형식이 맞지 않거나, 허용한 길이를 넘었거나, 문제가 없던 문장이나 코드가 사라졌거나, 사실이 달라졌거나, 오류가 증가했거나, 영어로 쓴 IT 용어를 한글로 바꿨으면 초안을 돌려줍니다. 앞뒤의 빈 줄은 초안과 같게 둡니다. */
export function acceptAnswer({ draft, reply, request = '', recent = request }, rules) {
  const problemsIn = (text) => answerProblems(text, rules, request, recent);
  const keep = (reason) => ({ text: draft, accepted: false, reason });
  const start = typeof reply === 'string' ? reply.indexOf('<answer>') : -1;
  const end = start === -1 ? -1 : reply.lastIndexOf('</answer>');
  if (end <= start) return keep('답변 tag가 없습니다.');
  const body = reply.slice(start + '<answer>'.length, end).trim();
  if (body.length === 0) {
    const greeting = problemsIn(draft).every((v) => DELETABLE.has(v.rule)) && sentencesOf(draft).length <= 1;
    return greeting ? { text: '', accepted: true, reason: null } : keep('수정한 글이 비어 있습니다.');
  }
  if (/^same\.?$/iu.test(body)) return keep('수정할 내용이 없습니다.');
  const [before, after] = [hangulCount(proseOf(draft)), hangulCount(proseOf(body))];
  if (after > before * 1.15 + 40) return keep('초안보다 길어졌습니다.');
  if (after === 0) return keep('한국어 답변이 아닙니다.');
  const changed = changedFacts(draft, body, withoutDeletable(draft, problemsIn));
  if (changed !== null) return keep(changed);
  const lost = lostContent(draft, body, problemsIn);
  if (lost !== null) return keep(lost);
  const text = autoReplace(`${/^\s*/u.exec(draft)[0]}${body}${/\s*$/u.exec(draft)[0]}`, rules, 'chat', { request }).text;
  const [found, foundBefore] = [text, draft].map((value) => checkText(value, rules, 'chat', answerOptions(request, rules, recent)));
  if (blockingViolations(found).length > blockingViolations(foundBefore).length) return keep('오류가 증가했습니다.');
  const koreanTerms = (violations) => violations.filter((v) => KOREAN_TERMS.has(v.rule)).length;
  if (koreanTerms(found) > koreanTerms(foundBefore)) return keep('영어로 쓴 IT 용어를 한글로 변경했습니다.');
  return { text, accepted: true, reason: null };
}
