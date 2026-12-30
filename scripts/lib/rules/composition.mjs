/* 언어 model이 쓴 글에 자주 나오는 구성을 찾습니다. 문장 하나를 보는 규칙과 문단이나 글 전체를 보는 규칙이 있습니다. 글의 종류에 따라 자연스러운 구성일 수 있으므로 기본 규칙에서는 모두 경고로 알립니다. */
import { isModifier } from '../conjugate.mjs';
import { endsWithAny, escapeRe, hangulLength, isKoreanProse, LIST_MARK, lineOf, maskCommaAsides, overDensity, proseLength, sentencesOf, stripQuoted, unitsOf } from '../text.mjs';
import { closingAdverbViolations, tailAdverbViolations } from './closing.mjs';
import { sentencesIn } from './connectives.mjs';
import { crowdedGlosses, repeatedInText } from './density.mjs';
import { headingsOf } from './notation.mjs';

/* 문서 맨 앞의 frontmatter를 공백으로 바꿉니다. */
const withoutFrontmatter = (text) => text.replace(/^---\n[\s\S]*?\n---(?=\n|$)/u, (head) => head.replace(/[^\n]/gu, ' '));

/* 목록, 표, 인용, 들여 쓴 줄을 뺀 문단입니다. 산문 문장이 없는 문단은 제외하고, 문장마다 줄 번호를 함께 돌려줍니다. */
function paragraphsOf(text, rules) {
  return unitsOf(text)
    .filter((unit) => !LIST_MARK.test(unit.text) && !/^\s*[|>]|^\s{2,}/u.test(unit.text))
    .map((unit) => ({
      ...unit,
      sentences: sentencesIn(unit.text)
        .filter((sentence) => isKoreanProse(sentence.text, rules.finalEndings, rules.sentenceMinHangulRatio))
        .map((sentence) => ({ text: sentence.text, line: unit.line + (unit.text.slice(0, sentence.start).match(/\n/g) ?? []).length })),
    }))
    .filter(({ sentences }) => sentences.length > 0);
}

/* 낱말 가운데 하나를 찾는 정규 표현식 pattern입니다. 긴 낱말부터 찾습니다. */
const anyOf = (words) => [...words].sort((a, b) => b.length - a.length).map(escapeRe).join('|');

/* 긴 글에서 허용 횟수를 늘리려고 곱하는 값입니다. 한글 1,000자까지는 1입니다. */
const scaleOf = (text) => Math.max(1, hangulLength(text) / 1000);

/* `재고`, `화면`처럼 끝 글자가 연결 어미와 같은 명사입니다. */
const NOT_LINKING = /^(?:재고|신고|사고|광고|창고|공고|경고|참고|화면|측면|도면|서면)$/u;

/* 1) 문장의 길이, 절을 이은 문장의 비율, 쉼표를 쓴 문장의 비율입니다. */
function sentenceShape(paragraphs, rules) {
  const sentences = paragraphs.flatMap((paragraph) => paragraph.sentences);
  const min = rules.minCompositionSentences ?? 0;
  if (min <= 0 || sentences.length < min) return [];
  const out = [];
  const total = sentences.length;
  const { line } = sentences[0];

  const lengths = sentences.map(({ text }) => proseLength(text));
  const [shortest, longest] = [Math.min(...lengths), Math.max(...lengths)];
  if (rules.uniformSentenceGap > 0 && longest - shortest <= rules.uniformSentenceGap) {
    out.push({
      rule: 'uniform-sentence',
      detail: `문장 ${total}개의 길이가 모두 ${shortest}~${longest}자로 비슷합니다. 이유나 조건 관계인 문장은 이어 쓰고, 내용이 많은 문장은 나눕니다.`,
      line,
    });
  }

  const links = (word) => !NOT_LINKING.test(word) && endsWithAny(word, rules.connectiveEndings);
  const joined = sentences.filter(({ text }) => text.split(/\s+/u).slice(0, -1).some((word) => links(word.replace(/,$/u, '')))).length;
  if (rules.minLinkedSentenceRatio > 0 && rules.connectiveEndings.length > 0 && joined / total < rules.minLinkedSentenceRatio) {
    out.push({
      rule: 'unlinked-sentence',
      detail: `연결 어미로 두 절을 이은 문장의 비율이 ${Math.floor((joined / total) * 100)}%로 기준 ${Math.round(rules.minLinkedSentenceRatio * 100)}%보다 낮습니다. 이유나 조건 관계인 두 문장은 "~므로", "~면"으로 이어 씁니다.`,
      line,
    });
  }

  const commas = sentences.filter(({ text }) => maskCommaAsides(text).includes(',')).length;
  if (rules.maxCommaSentenceRatio > 0 && commas / total > rules.maxCommaSentenceRatio) {
    out.push({
      rule: 'comma-ratio',
      detail: `쉼표를 쓴 문장의 비율이 ${Math.ceil((commas / total) * 100)}%로 기준 ${Math.round(rules.maxCommaSentenceRatio * 100)}%보다 높습니다. 없어도 뜻이 같은 쉼표는 삭제합니다.`,
      line,
    });
  }
  return out;
}

/* 2) 모든 문단의 문장 수가 비슷한 글입니다. */
function paragraphShape(paragraphs, rules) {
  const min = rules.minUniformParagraphs ?? 0;
  const counts = (rules.uniformParagraphSentences ?? []).map(Number);
  if (min <= 0 || paragraphs.length < min || !paragraphs.every(({ sentences }) => counts.includes(sentences.length))) return [];
  return [{
    rule: 'uniform-paragraph',
    detail: `문단 ${paragraphs.length}개가 모두 ${counts.join('문장이나 ')}문장입니다. 내용에 맞게 문단을 합치거나 나눕니다.`,
    line: paragraphs[0].line,
  }];
}

/* 문장을 끝맺는 말입니다. `습니다`나 `다`만 비교하면 모든 문장이 같아지므로 `했습니다`, `합니다`, `했다`처럼 바로 앞의 한 글자까지 봅니다. */
const FINAL_WORD = /[가-힣](?:습니다|니다|[어아]요|다|요)$/u;

/* 문장을 끝맺는 말을 돌려줍니다. 위 형식이 아니면 마지막 한글 세 글자까지 돌려줍니다. 끝에 붙은 괄호와 부호는 뺍니다. */
function tailOf(sentence) {
  const bareEnd = sentence.replace(/\([^()]*\)[^가-힣]*$/u, '').replace(/[^가-힣]+$/u, '');
  return (FINAL_WORD.exec(bareEnd) ?? /[가-힣]{1,3}$/u.exec(bareEnd))?.[0] ?? '';
}

/* 3) 한 문단에서 같은 말로 끝난 문장이 이어진 곳입니다. */
function sameEndings(paragraphs, rules) {
  const max = rules.maxSameEndings ?? 0;
  if (max <= 0) return [];
  const out = [];
  for (const { sentences } of paragraphs) {
    const tails = sentences.map(({ text }) => tailOf(text));
    let start = 0;
    for (let i = 1; i <= tails.length; i += 1) {
      if (i < tails.length && tails[i] === tails[start]) continue;
      if (tails[start].length > 0 && i - start > max) {
        out.push({
          rule: 'same-ending',
          detail: `한 문단에 ${JSON.stringify(`~${tails[start]}`)}처럼 같은 말로 끝난 문장이 ${i - start}개 이어졌습니다. 두 문장을 합치거나 서술어를 변경합니다.`,
          line: sentences[start].line,
        });
      }
      start = i;
    }
  }
  return out;
}

/* 4) 마지막 문장에서 `~해야 합니다`처럼 해야 할 일을 말하는 문단입니다. */
function obligations(paragraphs, text, rules) {
  const max = rules.maxObligationPer1k ?? 0;
  const endings = rules.obligationEndings ?? [];
  if (max <= 0 || endings.length === 0) return [];
  const hits = paragraphs.map(({ sentences }) => sentences.at(-1)).filter((sentence) => endsWithAny(sentence.text, endings));
  const allowed = max * scaleOf(text);
  if (hits.length <= allowed) return [];
  return [{
    rule: 'obligation-ending',
    detail: `"~해야 합니다", "필요합니다", "중요합니다" 같은 말로 끝난 문단이 ${hits.length}개로 이 길이의 글에 허용한 ${Math.floor(allowed)}개보다 많습니다. 해야 하는 일을 한곳에 모으거나 누가 언제 하는지 씁니다. 해야 한다는 뜻은 삭제하지 않습니다.`,
    line: hits.at(-1).line,
  }];
}

/* 5) `또한`, `따라서`, `첫째`처럼 접속 부사나 순서를 나타내는 말로 시작한 문단이 이어진 글입니다. */
function openerRuns(paragraphs, rules) {
  const max = rules.maxOpenerRun ?? 0;
  const openers = rules.paragraphOpeners ?? [];
  if (max <= 0 || openers.length === 0) return [];
  const opener = new RegExp(`^[*_]*(${anyOf(openers)})(?=[\\s,*_])`, 'u');
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length > max) {
      out.push({
        rule: 'opener-run',
        detail: `이어진 문단 ${run.length}개가 ${run.map(({ word }) => JSON.stringify(word)).join(', ')}처럼 접속 부사나 순서를 나타내는 말로 시작합니다. 이 말이 없어도 앞 문단과의 관계가 드러나면 삭제합니다.`,
        line: run[0].line,
      });
    }
    run = [];
  };
  for (const { text, line } of paragraphs) {
    const word = opener.exec(text.trimStart())?.[1];
    if (word === undefined) flush();
    else run.push({ word, line });
  }
  flush();
  return out;
}

/* `1)과 2)에 따라`, `1)안보다`처럼 번호에 조사나 `항`, `호`, `안`을 붙인 말입니다. 다른 곳에 적은 항목을 가리키므로 나열로 보지 않습니다. */
const PARTICLE = '(?:(?:에서|에|까지|부터|으로|로|보다)(?:는|도|만)?|과|와|의|을|를|은|는|이|가|도|만|이나|나)';
const REFERENCE = `(?!(?:(?:번|항|호|목|안)${PARTICLE}?|${PARTICLE})(?:[\\s,.]|$))`;

/* 문장 안에 쓴 번호입니다. `1)`, `(1)`, `①`을 찾습니다. */
const INLINE_NUMBER = new RegExp(`(?:^|[\\s,])\\(?(\\d{1,2})\\)(?=\\s*[가-힣A-Za-z])${REFERENCE}|([①-⑳])${REFERENCE}`, 'gu');

/* 번호 `1`과 `2`가 모두 있는지 봅니다. */
const startsCount = (numbers) => (numbers.includes('1') && numbers.includes('2')) || (numbers.includes('①') && numbers.includes('②'));

/* 줄 첫머리이거나 목록 표시, 인용 표시 바로 뒤인지 봅니다. 줄마다 번호를 하나씩 붙인 글은 이미 목록이므로 이런 자리의 번호는 문장에 이어 쓴 번호로 보지 않습니다. */
const opensLine = (text, index) => /^[\s*_>]*(?:[-*+]\s+)?$/u.test(text.slice(text.lastIndexOf('\n', index - 1) + 1, index));

/* 6) 목록으로 쓸 내용을 문장 안에 번호나 순서를 붙여 나열한 곳입니다. */
function inlineNumbers(text, rules) {
  const max = rules.maxInlineNumbers ?? 0;
  if (max <= 0) return [];
  const out = [];
  const words = rules.inlineNumberWords ?? [];
  if (words.length > 0) {
    const ordinal = new RegExp(`(?<![가-힣])(?:${anyOf(words)})(?=,|는|로|\\s)`, 'gu');
    for (const unit of unitsOf(text)) {
      const found = [...unit.text.matchAll(ordinal)].map((m) => m[0]);
      if (found.length <= max) continue;
      out.push({ rule: 'inline-numbering', detail: `한 문단에 ${found.map((word) => JSON.stringify(word)).join(', ')}처럼 순서를 붙여 나열했습니다. 번호 목록으로 씁니다.`, line: unit.line });
    }
  }
  const reported = [];
  for (const sentence of sentencesOf(text)) {
    const found = [...new Set([...sentence.text.matchAll(INLINE_NUMBER)].map((m) => m[1] ?? m[2]))];
    if (!startsCount(found)) continue;
    const line = lineOf(text, sentence.index);
    reported.push(line);
    out.push({ rule: 'inline-numbering', detail: `한 문장 안에 ${found.join(', ')}처럼 번호를 붙여 나열했습니다. 번호 목록으로 씁니다.`, line });
  }
  /* `1) 비용이 낮습니다. 2) 관리가 쉽습니다.`처럼 문장마다 번호를 하나씩 붙이고 줄을 바꾸지 않은 문단입니다. 표의 행은 칸마다 번호를 적을 수 있으므로 제외합니다. */
  for (const unit of unitsOf(text)) {
    const last = unit.line + unit.text.split('\n').length - 1;
    if (/^\s*\|/u.test(unit.text) || reported.some((line) => unit.line <= line && line <= last)) continue;
    const marks = [...unit.text.matchAll(INLINE_NUMBER)].map((m) => ({ number: m[1] ?? m[2], at: m.index + m[0].search(/[(\d①-⑳]/u) }));
    const found = [...new Set(marks.map(({ number }) => number))];
    if (!startsCount(found) || marks.every(({ at }) => opensLine(unit.text, at))) continue;
    out.push({ rule: 'inline-numbering', detail: `한 문단에서 문장마다 ${found.join(', ')}처럼 번호를 붙여 이어 썼습니다. 번호 목록으로 씁니다.`, line: unit.line });
  }
  return out;
}

/* 7) 문단 없이 목록만 이어진 글입니다. 제목은 문단으로 보지 않습니다. */
function listRuns(text, rules) {
  const max = rules.maxListRun ?? 0;
  if (max <= 0) return [];
  const runs = [];
  let blocks = [];
  let open = false;
  const flush = () => {
    if (blocks.length > max) runs.push(blocks);
    blocks = [];
    open = false;
  };
  text.split('\n').forEach((line, i) => {
    if (line.trim().length === 0) return;
    if (/^\s*#/u.test(line)) open = false;
    else if (LIST_MARK.test(line)) {
      if (!open) blocks.push(i + 1);
      open = true;
    } else if (!open || !/^\s{2,}\S/u.test(line)) flush();
  });
  flush();
  return runs.map((found) => ({
    rule: 'list-run',
    detail: `문단 없이 목록만 ${found.length}개 이어졌습니다. 목록 앞에 무엇을 나열하는지 알리는 문장을 쓰거나, 이유와 예외를 설명하는 항목은 문장으로 씁니다.`,
    line: found[0],
  }));
}

/* 8) 글의 순서만 알리는 제목과 문장으로 쓴 소제목입니다. 문서 맨 위의 제목과 질문으로 쓴 제목은 문장으로 쓴 소제목으로 집계하지 않습니다. */
function headingWording(text, rules) {
  const headings = headingsOf(text);
  const schematic = new Set(rules.schematicHeadings ?? []);
  const out = headings.filter(({ heading }) => schematic.has(heading.replace(/^\d+[.)]\s*/u, ''))).map(({ heading, line }) => ({
    rule: 'heading-wording',
    detail: `글의 순서만 알리는 제목입니다: ${JSON.stringify(heading)}. 그 절의 내용을 알 수 있는 명사구로 씁니다.`,
    line,
  }));
  const max = rules.maxSentenceHeadings ?? 0;
  const endings = rules.sentenceHeadingEndings ?? [];
  if (max <= 0 || endings.length === 0) return out;
  const found = headings.filter(({ heading, level, question }, i) => !(i === 0 && level === 1) && !question && endsWithAny(heading, endings));
  if (found.length > max) {
    out.push({
      rule: 'heading-wording',
      detail: `문장으로 쓴 소제목이 ${found.length}개로 기준 ${max}개보다 많습니다: ${found.slice(0, 3).map(({ heading }) => JSON.stringify(heading)).join(', ')}. 명사구로 씁니다.`,
      line: found[0].line,
    });
  }
  return out;
}

/* 따옴표를 붙인 짧은 말 뒤에 조사나 쉼표가 이어진 곳입니다. 문장을 인용한 곳은 제외합니다. */
const QUOTED_WORD = /(?<![A-Za-z0-9가-힣])(?:'([^'\n]{1,12})'|"([^"\n]{1,12})"|‘([^’\n]{1,12})’|“([^”\n]{1,12})”)(?=[가-힣,])/gu;

const QUOTED = '[\'"‘“][^\'"‘’“”\\n]{1,20}[\'"’”]';
const QUOTED_SHIFT = new RegExp(`${QUOTED}\\s?(?:에서|(?:을|를) 넘어)[^.!?\\n]{0,6}\\s?${QUOTED}\\s?으?로`, 'gu');

/* `소유에서 공유로, 판매에서 구독으로`처럼 짝을 맞춘 구절입니다. */
const PAIRED_SHIFT = /(?<![가-힣])([가-힣]{2,8})에서 ([가-힣]{1,8}?)으?로, ?([가-힣]{2,8})에서 ([가-힣]{1,8}?)으?로(?![가-힣])/gu;

/* 9) 강조하거나 대비하려고 쓴 따옴표, 짝을 맞춰 대비한 구절입니다. */
function quoteEmphasis(text, rules) {
  const out = [];
  const max = rules.maxQuotedEmphasis ?? 0;
  if (max > 0) {
    const hits = [...text.matchAll(QUOTED_WORD)].map((m) => ({ word: m[1] ?? m[2] ?? m[3] ?? m[4], index: m.index, end: m.index + m[0].length })).filter(({ word }) => /[가-힣]/u.test(word) && !/[.!?]/u.test(word));
    /* 제품 이름처럼 같은 말에 여러 번 붙인 따옴표는 하나로 계산합니다. `'대기', '진행', '완료'`처럼 쉼표로 이어 쓴 말은 값을 나열한 것이므로 묶어서 하나로 계산합니다. */
    const words = [];
    const seen = new Set();
    hits.forEach(({ word, index }, i) => {
      const listed = i > 0 && /^\s*,\s*$/u.test(text.slice(hits[i - 1].end, index));
      if (!listed && !seen.has(word)) words.push(word);
      seen.add(word);
    });
    const allowed = max * scaleOf(text);
    if (words.length > allowed) {
      out.push({
        rule: 'quote-emphasis',
        detail: `강조하려고 따옴표를 붙인 말이 ${words.length}개로 이 길이의 글에 허용한 ${Math.floor(allowed)}개보다 많습니다: ${words.slice(0, 4).map((word) => JSON.stringify(word)).join(', ')}. 인용한 말이 아니면 따옴표를 삭제합니다.`,
        line: lineOf(text, hits[0].index),
      });
    }
  }
  const maxShifts = rules.maxQuotedShifts ?? 0;
  if (maxShifts <= 0) return out;
  const shifts = [...text.matchAll(QUOTED_SHIFT)];
  if (shifts.length > maxShifts) {
    out.push({
      rule: 'quote-emphasis',
      detail: `따옴표로 두 말을 대비한 표현이 ${shifts.length}번 나와 기준 ${maxShifts}번보다 많습니다: ${JSON.stringify(shifts[0][0])}. 무엇이 어떻게 달라졌는지 문장으로 씁니다.`,
      line: lineOf(text, shifts[0].index),
    });
  }
  /* `서울에서 대전으로, 대전에서 부산으로`처럼 앞에서 도착한 곳에서 다시 출발하는 문장은 경로를 적은 것입니다. */
  for (const m of text.matchAll(PAIRED_SHIFT)) {
    if (m[2] === m[3]) continue;
    out.push({ rule: 'quote-emphasis', detail: `짝을 맞춰 대비한 구절을 썼습니다: ${JSON.stringify(m[0])}. 무엇이 어떻게 달라졌는지 문장으로 씁니다.`, line: lineOf(text, m.index) });
  }
  return out;
}

/* 10) `(이는 비용이 증가한다는 뜻입니다)`처럼 덧붙인 괄호 설명입니다. */
function parentheticalNotes(text, rules) {
  const max = rules.maxParentheticalNotes ?? 0;
  const openers = rules.parentheticalOpeners ?? [];
  if (max <= 0 || openers.length === 0) return [];
  const hits = [...text.matchAll(new RegExp(`[(（](?:${anyOf(openers)})[\\s,][^()（）\\n]*[)）]`, 'gu'))];
  if (hits.length <= max) return [];
  return [{
    rule: 'parenthetical-note',
    detail: `괄호 안에 "이는", "즉" 같은 말로 덧붙인 설명이 ${hits.length}개로 기준 ${max}개보다 많습니다: ${JSON.stringify(hits[0][0].slice(0, 40))}. 괄호 없이 문장으로 쓰거나 삭제합니다.`,
    line: lineOf(text, hits[0].index),
  }];
}

/* 끝 글자가 조사나 어미와 같은 명사입니다. 이런 명사가 이 목록에 없으면 조사나 어미가 붙은 말로 보고 그 자리에서 나열을 끊습니다. 그래서 긴 나열을 놓칠 수는 있어도 짧은 나열을 잘못 알리지는 않습니다. `검토결과`처럼 앞에 두 글자 이상을 붙여 쓴 말도 찾습니다. 한 글자만 붙은 말은 `연결과`처럼 조사가 붙은 말일 수 있으므로 제외합니다. */
const NOUN = /^(?:[가-힣]{2,})?(?:평가|휴가|허가|국가|증가|단가|원가|추가|참가|제도|정도|속도|온도|용도|한도|회의|문의|협의|합의|동의|주의|논의|강의|효과|결과|성과|경과|통과|초과|보고|사고|광고|재고|참고|경고|창고|신고|공고|경로|자료|완료|종료|치료|진료|의료|보안|추진|사진|촉진|개인|확인|승인|원인|할인|법인|디자인|파일|메일|휴일|역할|분할|제한|권한|기한|상한|하한|거래|미래|관리|처리|정리|서비스|이용자|사용자|담당자|관계자|소비자|투자|이자|환자|기자|임차인|임대인|부서|문서|견적서|계약서|보고서|신청서|순서|절차|단계|체계|설계|통계|집계|관계|기계|회계)$/u;

/* 조사나 어미로 끝난 어절(`BREAK`)과 부사, 관형사, `오늘`이나 `때` 같은 명사(`ADVERBS`)입니다. 여기서 명사 나열이 끊깁니다. */
const BREAK = /(?:[다고며면서지게야된될던인일해돼여어아려록데니나요죠까자듯채든들큼뿐씩및등를을은는이가의에로와과도만운런른긴친킨린난낸쓴]|하신|주신|되신|보내신|한|할|진|처럼|부터|조차|마저|밖에|번째)$/u;
const ADVERBS = new Set('기존 신규 실제 해당 전체 매우 다시 모두 가장 직접 함께 항상 이미 아직 계속 먼저 우선 현재 지금 오늘 내일 어제 매일 매월 매년 매주 매번 자주 이상 이하 미만 이후 이전 즉시 모든 여러 다른 같은 다음 이번 지난 최근 조금 전혀 반드시 아주 약간 더욱 특히 다만 만약 비록 결국 오직 단지 바로 따로 서로 새로 스스로 일부 전부 각각 각자 그대로 자동 미리 거의 대신 동안 가운데 때문 경우 하루 이틀 사흘 당시 직후 직전 주로 즉각 멀리 빨리 널리 어떤 무슨 어느 아무 온갖 골라 달라 몰라 올라 눌러 불러 흘러 후 전 중 시 간 내 뒤 때 수 것 약 총 단 또 더 덜 꼭 잘 못 안'.split(' '));

/* 조사나 `이다`가 붙은 명사입니다. 명사 나열의 마지막 낱말로 봅니다. */
const LAST_NOUN = /^[가-힣]{2,}?(?:에서|에게|까지|부터|처럼|보다|마다|으로|이나|이며|이고|입니다|이다|을|를|이|가|은|는|의|에|로|와|과|도|만)$/u;

/* 어절의 앞뒤에 붙은 굵은 글씨 표시, 괄호, 부호를 뗍니다. */
const bare = (word) => word.replace(/^[^가-힣A-Za-z0-9]+|[^가-힣A-Za-z0-9]+$/gu, '');

/* 이어 쓴 명사의 수입니다. `noun-chain-exempt`에 적은 `검토 결과 공유` 같은 구절은 낱말 하나로 계산합니다. */
function chainLength(chain, exempt) {
  let rest = ` ${chain.join(' ')} `;
  for (const phrase of exempt) rest = rest.replace(new RegExp(` ${escapeRe(phrase)}(?=[가-힣]{0,2} )`, 'gu'), ' 구절');
  return rest.trim().split(' ').length;
}

/* 11) 조사 없이 이어 쓴 명사입니다. */
function nounChains(sentence, max, exempt) {
  const found = [];
  let chain = [];
  const flush = () => {
    if (chain.length > max && chainLength(chain, exempt) > max) found.push(chain.join(' '));
    chain = [];
  };
  for (const [, gap, word] of sentence.matchAll(/(\s*)(\S+)/gu)) {
    /* 인라인 코드와 따옴표로 묶은 말은 공백으로 바뀌어 있습니다. 공백이 둘 이상이거나 줄이 바뀌면 그 자리에서 나열이 끊긴 것으로 봅니다. */
    if (gap.length > 1 || gap.includes('\n') || /^[*_("'“‘[]/u.test(word)) flush();
    const noun = bare(word);
    const stop = /[^가-힣A-Za-z0-9]$/u.test(word);
    if (/^[가-힣]{2,}$/u.test(noun) && !ADVERBS.has(noun) && (NOUN.test(noun) || !BREAK.test(noun))) {
      chain.push(noun);
      if (stop) flush();
      continue;
    }
    if (chain.length > 0 && LAST_NOUN.test(noun) && !isModifier(noun)) chain.push(noun);
    flush();
  }
  flush();
  return found;
}

/* 절을 끝내는 어미와 `문장이나`, `동사나`처럼 나열하는 조사입니다. 그 뒤에서는 꾸미는 말의 개수를 처음부터 다시 계산합니다. `분야`, `고려`, `참여`처럼 끝 글자만 같은 명사는 제외합니다. */
const CLAUSE_END = /(?:고|며|지만|(?<![화측도서표장])면|면서|어서|아서|해서|므로|니까|도록|는데|해|돼|되어|나|보내|[겨켜쳐꿔춰]|(?<!분)야|(?<![배고염격우])려|(?<![참기부대수])여|,)$/u;

/* `수정한 뒤`, `실행하는 동안`처럼 꾸미는 말과 함께 부사어가 되는 명사입니다. */
const ADVERBIAL_NOUN = /^(?:뒤|후|다음|때|경우|동안|채|만큼|대로|즉시|이후|이상|탓|덕분|바람)/u;

/* `할 수 있습니다`, `추가할 예정입니다`처럼 꾸미는 말과 함께 서술어를 이루는 명사입니다. */
const BOUND_NOUN = /^(?:(?:것|뿐|예정|계획|상태|정도|셈)|(?:수|줄|리|편|점|중)(?:이|가|은|는|을|를|도|에|만|밖에|인|입니다|이다|이며|이고|이므로|이지만)?$)/u;

/*
 * 12) 명사 하나를 겹겹이 꾸미는 말입니다. `작성한 함수가 값을 쓰는 동작을 검증하는 test`처럼 앞에서 꾸민 명사가 다음 꾸미는 말의 주어, 목적어, 부사어로 이어질 때만 함께 집계합니다.
 * 조사 `은`, `는`, `와`, `과`, `나`가 붙은 명사, 쉼표, 콜론, 절의 끝에서는 앞의 꾸미는 말과 관계가 끊기므로 처음부터 다시 계산합니다. `품목번호가 당사가 신고한`처럼 주어가 다시 나올 때도 같습니다.
 */
function nestedModifiers(sentence, max) {
  const words = sentence.trim().split(/\s+/u);
  let run = [];
  let best = [];
  let subject = false;
  const reset = () => {
    run = [];
    subject = false;
  };
  words.forEach((word, i) => {
    const next = bare(words[i + 1] ?? '');
    const clean = bare(word);
    if (isModifier(clean)) {
      if (ADVERBIAL_NOUN.test(next)) reset();
      else if (!BOUND_NOUN.test(next)) run.push(clean);
      subject = false;
    } else if (CLAUSE_END.test(clean) || /[은는]$/u.test(clean) || (/[와과]$/u.test(clean) && !NOUN.test(clean))) reset();
    else if (/[이가]$/u.test(clean) && !NOUN.test(clean)) {
      if (subject) reset();
      subject = true;
    }
    if (/[,:][*_]*$/u.test(word)) reset();
    if (run.length > best.length) best = [...run];
  });
  return best.length > max ? best : [];
}

/* 문장마다 명사 나열과 겹쳐 쓴 꾸미는 말을 봅니다. */
function wordChains(text, rules) {
  const maxNouns = rules.maxNounChain ?? 0;
  const maxModifiers = rules.maxNestedModifiers ?? 0;
  if (maxNouns <= 0 && maxModifiers <= 0) return [];
  const out = [];
  const plain = stripQuoted(text);
  for (const { text: sentence, index } of sentencesOf(plain)) {
    if (!isKoreanProse(sentence, rules.finalEndings, rules.sentenceMinHangulRatio)) continue;
    const line = lineOf(text, index + sentence.length - sentence.trimStart().length);
    if (maxNouns > 0) {
      /* `sentencesOf`는 줄바꿈을 공백으로 바꾸므로 줄이 바뀐 자리를 알 수 있게 원문에서 잘라 냅니다. */
      for (const chain of nounChains(plain.slice(index, index + sentence.length), maxNouns, rules.nounChainExempt ?? [])) {
        out.push({ rule: 'noun-chain', detail: `조사 없이 명사를 ${chain.split(' ').length}개 이어 썼습니다: ${JSON.stringify(chain)}. 조사와 동사를 넣어 무엇을 어떻게 하는지 씁니다.`, line });
      }
    }
    const modifiers = maxModifiers > 0 ? nestedModifiers(sentence, maxModifiers) : [];
    if (modifiers.length > 0) {
      out.push({ rule: 'nested-modifier', detail: `한 절에서 명사를 꾸미는 말을 ${modifiers.length}번 겹쳐 썼습니다: ${modifiers.map((word) => JSON.stringify(word)).join(', ')}. 문장을 나누거나 꾸미는 말을 서술어로 변경합니다.`, line });
    }
  }
  return out;
}

/* `안정성`, `최적화`, `체계적`처럼 접미사를 붙인 낱말입니다. `작성`, `변화`, `목적`처럼 끝 글자만 같은 낱말은 제외합니다. */
const ABSTRACT_WORD = /(?<![가-힣])[가-힣]{2,}(?:성|화|적)(?=(?:이|가|을|를|은|는|의|에|과|와|도|만|으로|로|인|하|되|한|된|합|됩|했|됐|할|될|해|돼)|[\s.,)])/gu;
const NOT_ABSTRACT = /(?:작성|생성|구성|달성|완성|형성|특성|여성|남성|음성|합성|편성|양성|개성|감성|대화|전화|영화|문화|변화|강화|완화|악화|목적|실적|지적|누적|면적|흔적|업적|표적|추적|이적|축적|유적|서적|국적|기적|부적|성적)$/u;

/* 13) 추상적인 뜻을 더하는 접미사의 빈도입니다. */
function abstractSuffixes(text, rules) {
  const hits = rules.maxAbstractSuffixPer1k > 0 ? [...text.matchAll(ABSTRACT_WORD)].filter((m) => !NOT_ABSTRACT.test(m[0])) : [];
  const density = overDensity(hits.length, hangulLength(text), rules.maxAbstractSuffixPer1k ?? 0, rules);
  if (density === null) return [];
  return [{
    rule: 'abstract-suffix-density',
    detail: `"-성", "-화", "-적"을 붙인 낱말을 한글 1,000자당 ${density.toFixed(1)}번 써서 기준 ${rules.maxAbstractSuffixPer1k}번보다 많습니다: ${[...new Set(hits.map((m) => m[0]))].slice(0, 5).map((word) => JSON.stringify(word)).join(', ')}. 무엇이 어떻게 달라지는지 동사로 씁니다.`,
    line: lineOf(text, hits[0].index),
  }];
}

/* 문장의 마지막 어절에서 괄호와 부호를 뗍니다. `회사마다 3~5%`처럼 숫자나 영어로 끝난 문장이면 빈 문자열을 돌려줍니다. */
function bareEndOf(sentence) {
  const end = sentence.replace(/\([^()]*\)[^가-힣A-Za-z0-9]*$/u, '').replace(/[^가-힣A-Za-z0-9]+$/u, '').split(/\s+/u).at(-1);
  return /[가-힣]$/u.test(end) ? end : '';
}

/* 합니다체나 해요체로 끝낸 문장입니다. `필요`, `소요`처럼 끝 글자만 같은 명사는 제외합니다. */
const isPolite = (end) => (/(?:니다|니까|십시오)$/u.test(end) && !/아니다$/u.test(end)) || /(?<![필중수주강개소동민])요$|죠$/u.test(end);

/* `증가했다`, `아니다`처럼 해라체로 끝낸 문장입니다. `회사마다`, `작년보다`처럼 조사로 끝난 말과 `캐나다`, `바다` 같은 명사는 제외합니다. */
const isPlain = (end) => /아니다$|(?<!니)다$/u.test(end) && !/(?:마다|보다|캐나다|바다|소다|베란다|르완다|우간다)$/u.test(end);

/* 받침의 번호입니다. `했`의 받침 `ㅆ`은 20이고 `할`의 받침 `ㄹ`은 8입니다. */
const finalOf = (ch) => (ch.charCodeAt(0) - 0xac00) % 28;

/* `길게`, `힘들게`처럼 `ㄹ` 받침 뒤에 `게`가 오지만 약속하는 말이 아닌 부사어입니다. */
const NOT_PROMISE = /(?:길|멀|달|글|늘|힘들|거칠)게$/u;

/* `도와줘`, `확인했어`, `보낼게`처럼 반말로 끝낸 문장입니다. `이해`, `올해` 같은 명사와 구별할 수 없는 `해`는 찾지 않습니다. */
const isCasual = (end) =>
  /(?:줘|할래|거야|잖아|없어|같아)$/u.test(end) ||
  (/[가-힣]어$/u.test(end) && finalOf(end.at(-2)) === 20) ||
  (/[가-힣]게$/u.test(end) && finalOf(end.at(-2)) === 8 && !NOT_PROMISE.test(end));

/* 14) 합니다체나 해요체 문장과 해라체 문장을 섞어 쓴 글입니다. 반말은 한 문장만 섞어 써도 알립니다. 따옴표로 인용한 말은 원문의 말투를 유지해야 하므로 집계하지 않습니다. */
function mixedRegister(paragraphs, rules) {
  const min = rules.minMixedRegisterSentences ?? 0;
  if (min <= 0) return [];
  const ends = paragraphs.flatMap(({ sentences }) => sentences).map(({ text, line }) => ({ end: bareEndOf(text), line }));
  const polite = ends.filter(({ end }) => isPolite(end));
  const plain = ends.filter(({ end }) => isPlain(end));
  const [casual] = ends.filter(({ end }) => isCasual(end));
  if (casual !== undefined && polite.length >= min) {
    return [{ rule: 'mixed-register', detail: `합니다체나 해요체로 쓴 글에 반말로 끝낸 문장을 섞어 썼습니다: ${JSON.stringify(`~${casual.end.slice(-4)}`)}. 한 가지 말투로 통일합니다.`, line: casual.line }];
  }
  if (Math.min(polite.length, plain.length) < min) return [];
  const [fewer] = plain.length <= polite.length ? plain : polite;
  return [{
    rule: 'mixed-register',
    detail: `한 글에 합니다체나 해요체로 끝낸 문장 ${polite.length}개와 해라체로 끝낸 문장 ${plain.length}개를 섞어 썼습니다: ${JSON.stringify(`~${fewer.end.slice(-4)}`)}. 한 가지 말투로 통일합니다.`,
    line: fewer.line,
  }];
}

/* 낱말이 네 개 이상인 영어 문장입니다. 화면 이름이나 제품 이름처럼 짧은 영어는 찾지 않습니다. */
const ENGLISH_SENTENCE = "[A-Za-z][A-Za-z'’-]*(?:[ ,;:.!?]+[A-Za-z0-9][A-Za-z0-9'’%-]*){3,}[.!?]?";
const KOREAN_NOTE = '(?=[^()\\n]*[가-힣]{2})[^()\\n]*';
const OPEN_QUOTE = '["“\'‘]';
const CLOSE_QUOTE = '["”\'’]';

/* 영어 문장을 인용하고 번역을 함께 적은 곳입니다. `"Done is better than perfect"(완벽보다 완료가 낫다)`처럼 괄호로 덧붙인 꼴, 한국어 인용 뒤에 영어 원문을 덧붙인 꼴, 다음 문장에서 `이는 ~라는 뜻입니다`로 옮긴 꼴을 찾습니다. */
const TRANSLATED_QUOTE = new RegExp(
  [
    `${OPEN_QUOTE}${ENGLISH_SENTENCE}${CLOSE_QUOTE}\\s?[(（]${KOREAN_NOTE}[)）]`,
    `${OPEN_QUOTE}(?=[^"“”'‘’\\n]*[가-힣]{2})[^"“”'‘’\\n]*${CLOSE_QUOTE}\\s?[(（]${OPEN_QUOTE}?${ENGLISH_SENTENCE}${CLOSE_QUOTE}?[)）]`,
    `${OPEN_QUOTE}${ENGLISH_SENTENCE}${CLOSE_QUOTE}[가-힣][^.!?\\n]*[.!?]\\s+(?:이는|이 말은|즉|다시 말해|번역하면|우리말로)[\\s,][^.!?\\n]*(?:뜻|의미)`,
  ].join('|'),
  'gu',
);

/* 15) 영어 문장과 번역을 함께 적은 인용입니다. */
function translatedQuotes(text, rules) {
  const max = rules.maxTranslatedQuotes ?? 0;
  if (max <= 0) return [];
  const hits = [...text.matchAll(TRANSLATED_QUOTE)];
  if (hits.length <= max) return [];
  return [{
    rule: 'translated-quote',
    detail: `영어 문장과 번역을 함께 적은 인용이 ${hits.length}개로 기준 ${max}개보다 많습니다: ${JSON.stringify(hits[0][0].slice(0, 40))}. 원문의 표현을 보여 줄 이유가 없으면 한국어로 옮기고 출처만 밝힙니다.`,
    line: lineOf(text, hits[0].index),
  }];
}

/* 문장이나 문단 하나만 봐도 알 수 있는 구성입니다. 편집한 문단이나 소스 주석만 검사할 때도 적용합니다. 소스 주석(`options.comment`)은 짧은 메모이므로 문장 끝의 반복은 보지 않습니다. */
export function passageViolations(source, rules, options = {}) {
  if (hangulLength(source) === 0) return [];
  const text = withoutFrontmatter(source);
  return [
    ...closingAdverbViolations(text, rules),
    ...(options.comment === true ? [] : sameEndings(paragraphsOf(text, rules), rules)),
    ...inlineNumbers(text, rules),
    ...wordChains(text, rules),
  ];
}

/* 글 전체를 봐야 알 수 있는 구성입니다. 글의 일부만 검사할 때는 적용하지 않습니다. 사용자가 답변의 말투를 정했으면(`options.anyRegister`) 말투를 섞어 쓴 글은 찾지 않습니다. */
export function wholeTextViolations(source, rules, options = {}) {
  if (hangulLength(source) === 0) return [];
  const text = withoutFrontmatter(source);
  const paragraphs = paragraphsOf(text, rules);
  const unquoted = paragraphsOf(stripQuoted(text), rules);
  return [
    ...sentenceShape(paragraphs, rules),
    ...paragraphShape(paragraphs, rules),
    ...obligations(paragraphs, text, rules),
    ...openerRuns(paragraphs, rules),
    ...listRuns(text, rules),
    ...headingWording(text, rules),
    ...quoteEmphasis(text, rules),
    ...parentheticalNotes(text, rules),
    ...abstractSuffixes(text, rules),
    /* `final-endings`에는 반말 어미가 없으므로 이 규칙에서는 어떤 말로 끝난 문장이든 봅니다. */
    ...(options.anyRegister === true ? [] : mixedRegister(paragraphsOf(stripQuoted(text), { ...rules, finalEndings: [] }), rules)),
    ...translatedQuotes(text, rules),
    ...tailAdverbViolations(unquoted.flatMap(({ sentences }) => sentences), rules),
    ...crowdedGlosses(text, rules),
    ...repeatedInText(text, rules),
  ];
}
