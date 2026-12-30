/* AI가 답변에 습관처럼 붙이는 인사와 제안을 찾는 규칙입니다. 사람이 직접 읽는 답변에만 적용합니다. */
import { lineOf, sentencesOf, stripQuoted } from '../text.mjs';

export const FILLER_HINT =
  '이 표현이 든 문장을 삭제하십시오. 답을 마친 뒤 붙인 인사와 답 앞에 붙인 머리말은 읽는 사람에게 새 정보를 주지 않습니다.';

export const OFFER_HINT =
  '묻지 않은 제안이면 이 문장을 삭제하십시오. 다음에 할 일이 있으면 바로 하거나 무엇을 할지 밝히십시오. 사용자가 정해야 하는 일이면 조건을 붙이지 말고 직접 물으십시오.';

/* 문장에서 조건 표현부터 제안을 끝맺는 표현까지 잘라 돌려줍니다. 둘이 이 순서로 나오지 않으면 null입니다. */
function offerSpan(sentence, conditions, endings) {
  let found = null;
  for (const condition of conditions) {
    const at = sentence.indexOf(condition);
    if (at === -1) continue;
    for (const ending of endings) {
      const end = sentence.indexOf(ending, at + condition.length);
      if (end === -1) continue;
      const span = sentence.slice(at, end + ending.length);
      if (found === null || span.length < found.length) found = span;
    }
  }
  return found;
}

/* 마지막 문단이 시작하는 위치입니다. */
const lastParagraphOf = (text) => /[\s\S]*\n[^\S\n]*\n/u.exec(text.trimEnd())?.[0].length ?? 0;

/*
 * 질문(`AskUserQuestion`), 계획(`ExitPlanMode`), 파일 설명(`SendUserFile`)처럼 도구에 넘기는 글은 보지 않습니다. 이런 글은 답변 본문이 아니고, 질문과 계획에는 사용자가 고를 작업을 제안하거나 앞으로 할 일을 알리는 문장이 들어가야 하기 때문입니다.
 * 코드 블록 안과 따옴표 안도 보지 않습니다. 사용자가 준 글이나 명령 출력을 옮겨 적은 곳이 많기 때문입니다.
 */
export function habitViolations(text, rules, target, { inFence = false, toolInput = false } = {}) {
  if (target !== 'chat' || inFence || toolInput) return [];
  const out = [];
  const written = stripQuoted(text);

  /* 1) 답을 마친 뒤 붙인 인사와 답 앞에 붙인 머리말입니다. */
  for (const phrase of rules.fillerPhrases ?? []) {
    const idx = written.indexOf(phrase);
    if (idx === -1) continue;
    out.push({
      rule: 'filler',
      detail: `답변에 습관처럼 붙이는 인사나 머리말을 썼습니다: ${JSON.stringify(phrase)}. ${FILLER_HINT}`,
      line: lineOf(text, idx),
    });
  }

  /* 2) 조건 표현 뒤 같은 문장에서 `~해 드리겠습니다`처럼 끝맺는 제안입니다. 제안은 주로 답변의 마지막 문단에 붙습니다. 그 앞 문단에 있는 `승인해 주시면 결과를 보고드리겠습니다` 같은 문장은 사용자가 부탁한 글의 일부일 때가 많으므로 보지 않습니다. */
  const conditions = rules.offerConditions ?? [];
  const endings = rules.offerEndings ?? [];
  if (conditions.length > 0 && endings.length > 0) {
    const from = lastParagraphOf(written);
    for (const { text: sentence, index } of sentencesOf(written)) {
      if (index + sentence.length <= from) continue;
      const span = offerSpan(sentence, conditions, endings);
      if (span === null) continue;
      out.push({
        rule: 'offer',
        detail: `조건을 붙여 다음 작업을 해 주겠다고 제안했습니다: ${JSON.stringify(span)}. ${OFFER_HINT}`,
        line: lineOf(text, index),
      });
    }
  }

  out.sort((a, b) => a.line - b.line);
  return out;
}
