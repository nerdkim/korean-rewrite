/* 낱말을 잡는 대신 습관처럼 쓰는 표현이 몇 번 나오는지 세는 규칙입니다. */
import { hangulLength, isKoreanProse, lineOf, overDensity, proseLength, sentencesOf, unitsOf } from '../text.mjs';
import { findTableWords, phraseIn } from './terms.mjs';

/* 조사나 `~하다`, `~되다`가 붙은 영어 낱말입니다. */
/* 낱말은 첫 번째 캡처 그룹에 담깁니다. */
const BOUND_ENGLISH = new RegExp(
  "\\b([A-Za-z][A-Za-z0-9'’]*(?:[-.][A-Za-z0-9]+)*)" +
    '(?:' +
    '\\s?(?:을|를|은|는|이|가|의|에서|에|으로|로|도|만|부터|까지|보다|처럼)(?=[\\s.,)\\]!?"\'\n]|$)' +
    '|(?:하|되|한|된|합|됩|했|됐|입|였)' +
    ')',
  'gu',
);

/* `한글(English)`처럼 괄호 안에 영어를 덧붙인 설명입니다. */
const PARENTHETICAL_GLOSS = /[가-힣]\s?\(([A-Za-z][A-Za-z0-9 ._-]{1,40})\)/gu;

/* `인공지능(AI)`, `사물인터넷(IoT)`처럼 낱말 뒤에 약어를 덧붙인 괄호입니다. 앞 낱말은 첫 번째 capture group에, 약어는 두 번째 capture group에 담깁니다. */
const ABBREVIATION_GLOSS = /([가-힣]{2,})\s?\(([A-Z]{2,6}|[A-Z][a-z]{1,2}[A-Z]{1,2}|K8s)\)/gu;

/* 통화, 시간대, 측정 단위입니다. `금액(KRW)`, `응답 시간(ms)`처럼 값의 단위를 밝힌 괄호이므로 용어 설명으로 보지 않습니다. */
const UNIT = /^(?:[KMGTP]i?B|KRW|USD|EUR|JPY|CNY|GBP|KST|UTC|GMT|VAT|ms|ns|sec|min|px|pt|dpi|kg|mg|km|cm|mm|m[Ll]|rpm|fps|[KMGkmg]?bps|[TQRtqr][Pp][Ss]|[kMG]?Hz|ppm|ppb|dB|mA|kW|kWh|kcal|EA|ea|pcs)$/;

/* 사람의 직책, 나라와 언어의 코드입니다. `홍길동(PM)`, `한국(KR)`, `한국어(KO)`는 앞말의 영어 이름이 아니라 그 대상의 정보를 덧붙인 것입니다. `제품 관리자(PM)`처럼 앞말이 직책 이름이면 영어 이름을 덧붙인 것으로 봅니다. */
const JOB = /^(?:PM|PO|PL|TL|PD|MD|AE|QA|HR|VP|CEO|CTO|CFO|COO|CMO|CPO|CIO|CISO)$/;
const JOB_NAME = /(?:관리자|책임자|경영자|담당자|기획자|개발자|매니저|임원|사장|이사|보증|인사)$/u;
const PLACE = /^(?:한국|대한민국|일본|미국|중국|대만|홍콩|싱가포르|베트남|태국|인도|인도네시아|말레이시아|필리핀|영국|독일|프랑스|이탈리아|스페인|캐나다|호주|브라질|유럽|(?:한국|영|일본|중국|독일|프랑스|스페인|베트남)어)$/u;
const describesTarget = (word, code) => (JOB.test(code) && !JOB_NAME.test(word)) || (code.length === 2 && PLACE.test(word));

/* 설명이 아니라 약어나 번호를 담은 괄호입니다. */
const CITATION = /^(?:[^a-z]*|[A-Z]{1,3}-?\d+[a-z]?)$/;

/* 설명 대신 식별자를 담은 괄호입니다. */
const IDENTIFIER = /_|[a-z][A-Z]|^[a-z][a-z0-9]*\.[a-z]/;

/* 굵게 표시한 강조 구간입니다. */
const BOLD = /\*\*[^*\n]+\*\*/g;

/* 대조 구문입니다. `뿐만 아니라`, `만이 아니라`처럼 내용을 덧붙이는 표현과 `다름이 아니라`는 세지 않습니다. */
/* `아니라는`, `아니라면` 같은 활용형도 세지 않습니다. */
const CONTRAST = {
  en: /\brather than\b/g,
  ko: /(?:(?<!뿐|만|다름)이|[가게])\s*아니라(?![가-힣])|라기보다/g,
};

/*
 * `max-repeats-per-unit` 같은 규칙에 적은 표현을 문단, 목록 항목, 표의 행마다 모읍니다. `또한|아울러=2`처럼 여러 표현을 함께 적은 항목은 하나로 모읍니다.
 * 제목과 따옴표 안에 쓴 표현, `exemptPhrases`에 적은 구절에 든 표현은 제외합니다. 단위마다 항목별로 허용 횟수(`limit`)와 찾은 자리(`hits`)를 돌려줍니다.
 */
function phrasesByUnit(text, table, exemptPhrases) {
  if (table.size === 0) return [];
  const units = unitsOf(text).map((unit) => ({ from: unit.line, to: unit.line + unit.text.split('\n').length - 1, found: new Map() }));
  let line = 1;
  let at = 0;
  for (const hit of findTableWords(text, [{ map: table, rule: 'repeated-phrase', verbs: true }], exemptPhrases)) {
    for (let next = text.indexOf('\n', at); next !== -1 && next < hit.index; next = text.indexOf('\n', at)) {
      line += 1;
      at = next + 1;
    }
    const unit = units.find(({ from, to }) => from <= line && line <= to);
    if (unit === undefined) continue;
    if (!unit.found.has(hit.key)) unit.found.set(hit.key, { limit: Number.parseInt(hit.right, 10), hits: [] });
    unit.found.get(hit.key).hits.push({ shown: phraseIn(text, hit), line, index: hit.index, end: hit.end });
  }
  return units.map(({ found }) => found);
}

const REPEAT_ADVICE = '뜻이 겹치는 문장은 합칩니다. 삭제해도 뜻이 같은 표현은 삭제합니다.';

/* 찾은 표현을 `"또한", "아울러" 표현이 합쳐서 3번`처럼 보여 줍니다. */
function shownPhrases(hits) {
  const shown = [...new Set(hits.map((hit) => JSON.stringify(hit.shown)))];
  return `${shown.join(', ')} 표현이 ${shown.length > 1 ? '합쳐서 ' : ''}${hits.length}번`;
}

/* 문단, 목록 항목, 표의 행 하나에서 `max-repeats-per-unit`에 적은 횟수보다 많이 쓴 항목을 찾습니다. */
const crowdedPhrases = (text, rules) =>
  phrasesByUnit(text, rules.maxRepeatsPerUnit ?? new Map(), rules.termExempt ?? [])
    .flatMap((found) => [...found.values()].filter(({ limit, hits }) => limit > 0 && hits.length > limit));

/*
 * 글 전체에서 `max-repeats-per-1k`에 적은 횟수보다 많이 쓴 표현을 찾습니다. 한글 1,000자까지는 적은 횟수만큼, 그보다 긴 글에서는 길이에 비례해 허용합니다.
 * 문단 하나에서 이미 알린 표현이면 다시 알리지 않습니다.
 */
export function repeatedInText(text, rules) {
  const table = rules.maxRepeatsPer1k ?? new Map();
  if (table.size === 0) return [];
  const whole = new Map();
  for (const found of phrasesByUnit(text, table, rules.termExempt ?? [])) {
    for (const [key, { limit, hits }] of found) {
      if (!whole.has(key)) whole.set(key, { limit, hits: [] });
      whole.get(key).hits.push(...hits);
    }
  }
  const scale = Math.max(1, hangulLength(text) / 1000);
  const over = [...whole.values()].filter(({ limit, hits }) => limit > 0 && hits.length > limit * scale);
  if (over.length === 0) return [];
  const reported = crowdedPhrases(text, rules).flatMap(({ hits }) => hits);
  return over.filter(({ hits }) => !hits.some((hit) => reported.some(({ index, end }) => index < hit.end && hit.index < end))).map(({ limit, hits }) => ({
    rule: 'repeated-phrase',
    detail: `글 전체에 ${shownPhrases(hits)} 나와 이 길이의 글에 허용한 ${Math.floor(limit * scale)}번보다 많습니다. ${REPEAT_ADVICE}`,
    line: hits.at(-1).line,
  }));
}

/*
 * 괄호 안에 영어를 덧붙인 용어를 글에 나온 순서대로 돌려줍니다. 식별자, 번호, 단위, 직책, 나라 코드를 담은 괄호는 제외합니다. 표에는 `이름(name)`처럼 항목마다 영어 이름을 적거나 같은 이름을 여러 번 적을 수 있으므로 표에 쓴 괄호도 제외합니다.
 * 약어는 `인공지능(AI)`처럼 앞 낱말까지 같을 때만 같은 용어로 봅니다. `담당자(AI)`와 `인공지능(AI)`은 서로 다른 설명입니다.
 */
function glossesOf(text) {
  const inTable = (index) => /^\s*\|/u.test(text.slice(text.lastIndexOf('\n', index - 1) + 1, index + 1));
  const words = [...text.matchAll(PARENTHETICAL_GLOSS)]
    .map((m) => ({ term: m[1].trim(), index: m.index }))
    .filter(({ term }) => !CITATION.test(term) && !IDENTIFIER.test(term) && !UNIT.test(term))
    .map((found) => ({ ...found, key: found.term.toLowerCase() }));
  const abbreviations = [...text.matchAll(ABBREVIATION_GLOSS)]
    .filter((m) => !UNIT.test(m[2]) && !describesTarget(m[1], m[2]))
    .map((m) => ({ term: `${m[1]}(${m[2]})`, index: m.index, key: `${m[1]}(${m[2]})` }));
  return [...words, ...abbreviations].filter(({ index }) => !inTable(index)).sort((a, b) => a.index - b.index);
}

/* 용어마다 괄호로 영어를 덧붙인 글을 찾습니다. 용어의 수가 `max-english-gloss-per-1k`보다 많으면 알립니다. 여러 번 덧붙인 용어도 하나로 계산하며, 한글 1,000자보다 긴 글에서는 길이에 비례해 허용합니다. */
export function crowdedGlosses(text, rules) {
  const max = rules.maxEnglishGlossPer1k ?? 0;
  if (max <= 0) return [];
  const terms = new Map();
  for (const { key, term, index } of glossesOf(text)) if (!terms.has(key)) terms.set(key, { term, index });
  const allowed = max * Math.max(1, hangulLength(text) / 1000);
  if (terms.size <= allowed) return [];
  const found = [...terms.values()];
  return [{
    rule: 'repeated-gloss',
    detail: `괄호 안에 영어를 덧붙인 용어가 ${found.length}개로 이 길이의 글에 허용한 ${Math.floor(allowed)}개보다 많습니다: ${found.slice(0, 4).map(({ term }) => JSON.stringify(term)).join(', ')}. 독자가 영어 이름도 알아야 하는 용어에만 처음 한 번 덧붙입니다.`,
    line: lineOf(text, found[0].index),
  }];
}

export function densityViolations(text, rules) {
  const out = [];
  /* 한글이 없으면 한국어 문법 규칙을 적용하지 않습니다. */
  const hasHangul = hangulLength(text) > 0;

  /* 1) 한 문장에서 조사나 `~하다`, `~되다`가 붙은 영어 낱말 수입니다. */
  if (hasHangul && rules.maxBoundEnglishPerSentence > 0) {
    for (const sentence of sentencesOf(text)) {
      if (!/[가-힣]/u.test(sentence.text)) continue;
      if (!isKoreanProse(sentence.text, rules.finalEndings, 0)) continue;
      const words = [...new Set([...sentence.text.matchAll(BOUND_ENGLISH)].map((m) => m[1].toLowerCase()))];
      if (words.length <= rules.maxBoundEnglishPerSentence) continue;
      out.push({
        rule: 'bound-english',
        detail: `한국어 문장 하나에 조사나 "~하다", "~되다"가 붙은 서로 다른 영어 낱말이 ${words.length}개로 기준 ${rules.maxBoundEnglishPerSentence}개보다 많습니다: ${words
          .slice(0, 6)
          .map((w) => JSON.stringify(w))
          .join(', ')}. 문장을 나누십시오. 용어를 한국어로 변경하지는 마십시오.`,
        line: lineOf(text, sentence.index),
      });
    }
  }

  /* 2) 같은 영어 용어를 괄호로 다시 설명한 것입니다. */
  if (hasHangul && rules.maxRepeatedEnglishGloss > 0) {
    const seen = new Map();
    for (const { key, term, index } of glossesOf(text)) {
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      if (count <= rules.maxRepeatedEnglishGloss) continue;
      out.push({
        rule: 'repeated-gloss',
        detail: `같은 용어에 영어를 ${count}번 덧붙였습니다: ${JSON.stringify(term)}. 영어는 처음 한 번만 덧붙입니다.`,
        line: lineOf(text, index),
      });
    }
  }

  /* 3) 굵게 표시한 강조의 개수입니다. */
  if (rules.maxBoldPerUnit > 0) {
    for (const unit of unitsOf(text)) {
      const hits = unit.text.match(BOLD) ?? [];
      if (hits.length <= rules.maxBoldPerUnit) continue;
      out.push({
        rule: 'bold-density',
        detail: `문단이나 항목 하나에 굵은 글씨가 ${hits.length}개로 기준 ${rules.maxBoldPerUnit}개보다 많습니다.`,
        line: unit.line,
      });
    }
  }

  /* 4) 대조 구문입니다. */
  const prose = proseLength(text);
  for (const [language, re] of Object.entries(CONTRAST)) {
    const limit = rules.maxContrastPer1k[language];
    if (limit === undefined || prose === 0) continue;
    const hits = [...text.matchAll(re)];
    const density = overDensity(hits.length, prose, limit, rules);
    if (density === null) continue;
    out.push({
      rule: 'contrast-density',
      detail: `대조 구문을 ${hits.length}회 썼습니다. 1000자당 ${density.toFixed(2)}회입니다.`,
      line: lineOf(text, hits[hits.length - 1].index),
    });
  }

  /* 5) 문단, 목록 항목, 표의 행 하나에서 반복한 표현입니다. */
  if (hasHangul) {
    out.push(...crowdedPhrases(text, rules).map(({ limit, hits }) => ({
      rule: 'repeated-phrase',
      detail: `문단, 목록 항목, 표의 행 하나에 ${shownPhrases(hits)} 나와 허용 횟수인 ${limit}번보다 많습니다. ${REPEAT_ADVICE}`,
      line: hits.at(-1).line,
    })));
  }

  out.sort((a, b) => a.line - b.line);
  return out;
}
