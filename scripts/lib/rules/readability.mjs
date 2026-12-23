/* 한 번 읽어서는 뜻을 알기 어려운 문장과 문단을 찾습니다. */
import { hangulLength, lineOf, maskAddresses, sentencesOf } from '../text.mjs';

/* 출처 번호, 날짜, 시각, 버전, 조항처럼 결과 수치가 아닌 숫자입니다. */
const NOT_FIGURES = [
  /\[\d{1,4}(?::[^\]\n]*)?\]/gu,
  /\d{4}[-./]\d{1,2}(?:[-./]\d{1,2})?/gu,
  /(?:\d{2,4}년\s*)?\d{1,2}월(?:\s*\d{1,2}일)?|\d{2,4}년|\d{1,2}일(?=[에의까부 ,.])/gu,
  /(?:오전|오후)?\s*\d{1,2}시(?:\s*\d{1,2}분)?(?!간)|\d{1,2}:\d{2}(?::\d{2})?/gu,
  /[A-Za-z]*\d+(?:\.\d+){2,}[A-Za-z0-9.-]*|\bv\d+(?:\.\d+)*/giu,
  /제\s?\d+(?:조|항|호|장|절)(?:의\s?\d+)?/gu,
  /[#@A-Za-z_-]+-?\d[\w.-]*/gu,
  /\d+(?:단계|차|번째|주차|분기|페이지|쪽|절|장|줄)(?![가-힣])/gu,
];

const FIGURE = /[$₩€£¥]?\d[\d,]*(?:\.\d+)?(?:\s?[~∼-]\s?[$₩€£¥]?\d[\d,]*(?:\.\d+)?)?/gu;

/* 문장에 든 결과 수치의 수입니다. `6.5~8`처럼 범위로 쓴 수치는 하나로 계산합니다. */
export function figureCount(sentence) {
  const bare = NOT_FIGURES.reduce((out, re) => out.replace(re, ' '), sentence.replace(/^\s*\d+[.)]\s/u, ''));
  return (bare.match(FIGURE) ?? []).length;
}

/* `3시간 x $2 = $6`처럼 수치를 연산 기호로 이은 식입니다. */
const TERM = '\\(?[$₩€£¥]?\\d[\\d,.]*\\)?\\s?[A-Za-z%가-힣]{0,8}\\)?';
const FORMULA = new RegExp(`${TERM}(?:\\s?[×÷]\\s?|\\s[xX*+-]\\s)${TERM}`, 'u');

/* 식의 답을 함께 썼거나 금액이 든 식만 계산 과정으로 봅니다. `3 x 3 배열`과 `1920 x 1080`은 크기입니다. */
const isCalculation = (sentence, formula) => /[$₩€£¥]\s?\d|\d\s?(?:원|만원|억원|달러)/u.test(formula) || /=\s?\(?[$₩€£¥]?\d/u.test(sentence);

/* 줄 첫머리에 콜론을 붙여 쓴 짧은 이름표입니다. 앞에 글머리표나 번호가 있거나 이름표를 굵은 글씨로 써도 찾습니다. */
const LABEL = /^\s*(?:[-*+]\s+|\d+[.)]\s+)?(?:\*\*|__)?([가-힣A-Za-z][가-힣A-Za-z0-9 /]{0,13}?)(?:\*\*|__)?[:：](?:\*\*|__)?\s+(\S.*)$/u;

/* 굵은 글씨로 이름을 단 목록 항목입니다. 문서에서는 이런 항목에 용어와 설명을 적으므로 이름표 문단으로 보지 않습니다. 답변과 commit 메시지에서는 번호를 붙인 항목만 절차나 기준을 적은 것으로 보고 제외합니다. */
const NAMED_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?:\*\*|__)/u;
const NUMBERED_ITEM = /^\s*\d+[.)]\s+(?:\*\*|__)/u;

const PARENTHESES = /[(（]([^()（）\n]+)[)）]/gu;

export function readabilityViolations(source, rules, target = 'chat') {
  const out = [];
  /* 문서 맨 앞의 frontmatter는 산문이 아니므로 공백으로 바꿉니다. */
  const text = maskAddresses(source.replace(/^---\n[\s\S]*?\n---(?=\n|$)/u, (head) => head.replace(/[^\n]/gu, ' ')));
  const maxFigures = rules.maxFiguresPerSentence ?? 0;
  const maxAside = rules.maxParenthesisChars ?? 0;
  const maxLabel = rules.maxLabelSentences ?? 0;

  for (const { text: sentence, index } of sentencesOf(text)) {
    if (hangulLength(sentence) < 8) continue;
    const at = index + sentence.length - sentence.trimStart().length;
    const formula = maxFigures > 0 ? FORMULA.exec(sentence) : null;
    if (formula !== null && isCalculation(sentence, formula[0])) {
      out.push({
        rule: 'inline-formula',
        detail: `문장 안에 계산식을 썼습니다: ${JSON.stringify(formula[0].trim())}. 계산 결과만 쓰고 과정이 필요하면 글 끝에 표로 정리합니다.`,
        line: lineOf(text, index + formula.index),
      });
    }
    const figures = maxFigures > 0 ? figureCount(sentence) : 0;
    if (figures > maxFigures) {
      out.push({
        rule: 'figure-crowding',
        detail: `한 문장에 쓴 수치가 ${figures}개로 기준 ${maxFigures}개보다 많습니다. 결론에 필요한 수치만 남기거나 표로 정리합니다.`,
        line: lineOf(text, at),
      });
    }
  }

  if (maxAside > 0) {
    for (const m of text.matchAll(PARENTHESES)) {
      const length = m[1].replace(/\s+/gu, '').length;
      if (length <= maxAside || hangulLength(m[1]) < maxAside / 3) continue;
      out.push({
        rule: 'long-parenthesis',
        detail: `괄호 안의 글이 ${length}자로 기준 ${maxAside}자보다 깁니다. 독자에게 필요하면 문장이나 목록으로 쓰고 필요하지 않으면 삭제합니다.`,
        line: lineOf(text, m.index),
      });
    }
  }

  if (maxLabel > 0) {
    let at = 0;
    for (const line of text.split('\n')) {
      const m = (target === 'doc' ? NAMED_ITEM : NUMBERED_ITEM).test(line) ? null : LABEL.exec(line);
      const sentences = m === null ? 0 : sentencesOf(m[2]).filter((s) => hangulLength(s.text) >= 5).length;
      if (sentences > maxLabel) {
        out.push({
          rule: 'label-paragraph',
          detail: `이름표 ${JSON.stringify(m[1])} 뒤에 이어 쓴 문장이 ${sentences}개로 기준 ${maxLabel}개보다 많습니다. 이름표를 빼고 결론부터 문장으로 씁니다.`,
          line: lineOf(text, at),
        });
      }
      at += line.length + 1;
    }
  }
  return out;
}
