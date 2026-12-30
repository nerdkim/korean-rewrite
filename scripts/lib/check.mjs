/* 규칙을 하나씩 실행하고 위반을 경고와 오류로 나눕니다. */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fenceRules, RULE_FENCE } from './rules.mjs';
import { blankQuoteRegions, onlyFenced, stripCode } from './text.mjs';
import { koreanCommentsOf } from './comments.mjs';
import { isDocPath, isGeneralReaderPath, isSourcePath, MESSAGE_TARGETS, TARGETS, targetForPath, toProjectRelative } from './targets.mjs';
import { commitEndingViolations, commitRules, nominalizeCommit, usesNominalEnding } from './commit.mjs';
import { charViolations } from './rules/chars.mjs';
import { registerViolations } from './rules/register.mjs';
import { punctuationViolations } from './rules/punctuation.mjs';
import { structureViolations } from './rules/structure.mjs';
import { translationeseViolations } from './rules/translationese.mjs';
import { vocabularyViolations } from './rules/vocabulary.mjs';
import { connectiveViolations } from './rules/connectives.mjs';
import { densityViolations } from './rules/density.mjs';
import { attributionViolations } from './rules/attribution.mjs';
import { passageViolations, wholeTextViolations } from './rules/composition.mjs';
import { notationViolations } from './rules/notation.mjs';
import { habitViolations } from './rules/habits.mjs';
import { nativeVerbViolations } from './rules/native.mjs';
import { tableCatchesWord } from './rules/terms.mjs';
import { REPORT_RULES, applyReplacements, asksForWording, mentions, wordsIn } from './replace.mjs';
import { colonViolations, labelsIn } from './rules/colon.mjs';
import { readabilityViolations } from './rules/readability.mjs';
import { selfReferenceViolations } from './rules/selfReference.mjs';

/* 문서가 일반 독자가 읽는 글이라고 밝히는 줄입니다. 코드 블록 밖에 이 줄이 있으면 파일 전체에 IT 용어 표 규칙을 적용하지 않습니다. */
export const GENERAL_READER_MARK = /^[ \t]*<!--[ \t]*korean-style:[ \t]*general-reader[ \t]*-->[ \t]*$/mu;

/* 일반 독자가 읽는 글인지 봅니다. 경로가 `general-reader-globs`에 들었거나 문서에 일반 독자용 표시 줄이 있으면 일반 독자가 읽는 글로 봅니다. */
function isGeneralReader(text, target, path, rules) {
  if (isGeneralReaderPath(path, rules)) return true;
  return target === 'doc' && GENERAL_READER_MARK.test(stripCode(text));
}

/*
 * 텍스트 하나를 검사해 위반 목록을 돌려줍니다.
 * `options.path`는 파일 경로입니다. 소스 파일에서 주석을 뽑을 때와 일반 독자용 경로를 가릴 때 씁니다.
 * `options.toolInput`이 true이면 도구에 넘기는 글로 봅니다. 이때는 답변과 마찬가지로 `chat-advisory-rules`에 든 규칙에 걸린 표현을 경고로 보고합니다.
 * `options.keep`은 사용자가 요청에 직접 쓴 낱말의 집합입니다. 외래어 표기, 프로젝트 표기, 오타 규칙은 이 낱말을 위반으로 보고하지 않습니다.
 * `options.anyRegister`가 true이면 사용자가 말투를 정한 답변으로 보고 말투와 명령 어미를 검사하지 않습니다.
 * `options.labels`는 사용자가 요청에 콜론을 붙여 쓴 이름표의 집합입니다. 이 이름표 뒤의 콜론은 위반으로 보고하지 않습니다.
 * `options.anyColon`이 true이면 콜론을 검사하지 않습니다.
 * `options.bot`이 true이면 bot이 쓴 글로 봅니다. 이때만 bot이 자기 자신을 1인칭으로 부른 곳을 찾는 `self-reference` 규칙을 적용합니다.
 * `options.part`가 true이면 글의 일부로 보고 글 전체를 봐야 알 수 있는 구성은 검사하지 않습니다.
 */
export function checkText(input, projectRules, target = 'chat', options = {}) {
  if (typeof input !== 'string' || input.trim().length === 0) return [];
  if (!TARGETS.includes(target)) throw new Error(`알 수 없는 검사 종류입니다: ${target}`);
  const rules = target === 'commit' ? commitRules(projectRules) : projectRules;

  /* 한글 자모를 완성형 음절로 합칩니다. 인용 구간은 문서에서만 건너뜁니다. 답변이나 commit 메시지를 인용 표시로 감싸 검사를 피하지 못하게 합니다. */
  const normalized = input.normalize('NFC');
  const rawText = target === 'doc' ? blankQuoteRegions(normalized, rules.quoteMarker) : normalized;

  const inFence = options.inFence === true;
  const toolInput = options.toolInput === true;
  const generalReader = options.generalReader ?? isGeneralReader(rawText, target, options.path, rules);

  /* 소스 파일은 주석만 봅니다. */
  if (target === 'comment' && !inFence) {
    if (typeof options.path !== 'string') return [];
    const comments = koreanCommentsOf(rawText, options.path);
    if (comments.trim().length === 0) return [];
    /* 뽑아낸 주석은 문서와 같은 규칙(`doc`)으로 다시 검사합니다. */
    return checkText(comments, rules, 'doc', { inFence: false, generalReader, comment: true });
  }

  /* 도구에 넘기는 글과 답변에서는 `chat-advisory-rules`에 든 규칙에 걸린 표현도 경고로 보고합니다. */
  const advisory = new Set(rules.advisoryRules ?? []);
  const relaxed = new Set(target === 'chat' || toolInput ? rules.chatAdvisoryRules ?? [] : []);
  const blocking = (rule) => !advisory.has(rule) && !relaxed.has(rule);

  const text = stripCode(rawText);
  const violations = [
    ...charViolations(text, rules),
    ...registerViolations(text, options.anyRegister === true ? { ...rules, bannedRegisterEndings: [], imperativeEndings: [] } : rules, target, inFence),
    ...habitViolations(text, rules, target, { inFence, toolInput }),
    ...punctuationViolations(text, rules),
    ...structureViolations(text, rules),
    ...translationeseViolations(text, rules),
    ...vocabularyViolations(text, rules, target, {
      terms: !generalReader,
      termsBlocking: blocking('transliteration'),
      keep: options.keep,
      hint: target === 'doc' && !toolInput && !inFence,
    }),
    ...nativeVerbViolations(text, rules),
    ...connectiveViolations(text, rules),
    ...densityViolations(text, rules),
    ...attributionViolations(text, rules),
    ...notationViolations(text, rules, rawText),
    ...readabilityViolations(text, rules, target),
    ...passageViolations(text, rules, { comment: options.comment }),
    /* 소스 주석은 파일 여러 곳에 나눠 쓴 글이므로 전체를 글 하나로 보지 않습니다. */
    ...(options.part === true || options.comment === true ? [] : wholeTextViolations(text, rules, { anyRegister: options.anyRegister })),
    ...(target === 'commit' && !inFence ? commitEndingViolations(rawText, rules) : []),
    /* Agent에게 주는 prompt와 일반 독자용 글에서는 콜론을 검사하지 않습니다. */
    ...(generalReader || options.anyColon === true || (toolInput && target === 'doc') ? [] : colonViolations(text, rules, { raw: rawText, target, comment: options.comment, labels: options.labels })),
    ...(options.bot === true ? selfReferenceViolations(text, rules) : []),
  ];

  if (!inFence) {
    const inside = fenceRules(rules);
    const fenced = onlyFenced(rawText, ({ info, output }) => info === RULE_FENCE || output);
    /* 실행 결과를 옮긴 코드 블록에서는 표기와 말투를 원문대로 두어야 하므로 금지 문자와 생성 표시만 찾습니다. */
    const output = onlyFenced(rawText, (block) => !block.output);
    const found = [
      ...(fenced.trim().length > 0 ? checkText(fenced, inside, target, { inFence: true, toolInput, generalReader, keep: options.keep, anyRegister: options.anyRegister, bot: options.bot === true }) : []),
      ...charViolations(output, inside),
      ...attributionViolations(output, inside),
    ];
    for (const v of found) violations.push({ ...v, detail: `${v.detail} 코드 블록 안에서 찾은 위반입니다.` });
  }

  violations.sort((a, b) => a.line - b.line);
  return violations.map(v => ({ ...v, severity: blocking(v.rule) ? 'error' : 'warning' }));
}

export const blockingViolations = violations => violations.filter(v => v.severity !== 'warning');

/* 사용자가 말투를 정했는지 볼 최근 요청의 수입니다. */
export const RECENT_REQUESTS = 5;

/*
 * 답변을 검사할 때 `checkText`에 넘길 값을 요청에서 정합니다. `recent`는 이번 요청을 포함한 최근 요청을 이어 붙인 글입니다.
 * 사용자가 프로젝트와 다른 말투로 써 달라고 했거나 글을 다듬어 달라고 했으면 답변의 말투를 검사하지 않습니다. `조금 더 짧게 써줘`처럼 말투를 다시 말하지 않은 요청에서도 앞에서 정한 말투를 지키도록 최근 요청까지 봅니다.
 * 일반 독자가 읽을 글을 부탁했으면 IT 용어 표, 보고서 용어, 콜론 규칙을 적용하지 않습니다. 글을 다듬어 달라고 했을 때도 콜론을 검사하지 않습니다.
 */
export const answerOptions = (request, rules, recent = request) => ({
  keep: wordsIn(request, rules),
  anyRegister: mentions(recent, (rules.registerRequests ?? []).filter((word) => word !== rules.register)) || mentions(request, rules.wordingRequests),
  generalReader: mentions(request, rules.generalReaderRequests),
  anyColon: mentions(request, rules.wordingRequests),
  labels: labelsIn(request, rules),
});

/*
 * 글에서 정해진 낱말을 바꿉니다. 답변, commit 메시지, PR과 issue에 올리는 글에서는 `message-replace-rules`에 든 규칙도 적용합니다. 글을 다듬어 달라는 요청에 대한 답변처럼 부탁받은 글이 든 답변에서는 이 가운데 실무 표현과 과거형 규칙만 적용하고, Claude의 작업 보고에 쓴 말만 치환합니다.
 * 문서와 소스 주석에서 IT 용어 표에 걸리는 낱말은 검사기가 영어 원어로 쓰라고 알리므로 외래어 표기를 바꾸지 않습니다.
 * `향후`를 먼저 삭제하고 낱말을 바꿉니다. 그래야 `향후 서버를`에서 문장 첫머리에 온 `server`의 첫 글자를 대문자로 씁니다. Commit 메시지는 마지막에 문장 끝을 명사형으로 변경하므로 과거형을 `수정하였습니다`처럼 풀어 쓰지 않습니다.
 * `options.request`는 사용자의 요청이고 나머지는 `checkText`와 `applyReplacements`에 넘기는 값과 같습니다.
 */
export function autoReplace(text, rules, target = 'chat', options = {}) {
  if (typeof text !== 'string' || text.length === 0) return { text, changes: [] };
  const general = options.generalReader ?? isGeneralReader(text, target, options.path, rules);
  const message = MESSAGE_TARGETS.has(target) && !general ? rules.messageReplaceRules ?? [] : [];
  const reportsOnly = asksForWording(options.request, rules);
  const nominal = target === 'commit' && usesNominalEnding(rules);
  const tables = (options.tables ?? [...(rules.autoReplaceRules ?? []), ...message.filter((rule) => !reportsOnly || REPORT_RULES.includes(rule))]).filter((rule) => !(nominal && rule === 'past-tense'));
  const blocks = target !== 'chat' && options.toolInput !== true && !(rules.advisoryRules ?? []).includes('transliteration');
  const terms = !general && blocks && rules.bannedTransliteration.size > 0 && !tables.includes('transliteration');
  const table = [{ map: rules.bannedTransliteration, rule: 'transliteration' }];
  const common = { ...options, keep: options.keep ?? wordsIn(options.request, rules), reportsOnly, skip: (word, rule) => terms && rule === 'loanword-spelling' && tableCatchesWord(word, table) };
  const isAdverb = (rule) => rule === 'closing-adverb';
  const steps = [
    (now, range) => applyReplacements(now, rules, target, { ...common, range, tables: tables.filter(isAdverb) }),
    (now, range) => applyReplacements(now, rules, target, { ...common, range, tables: tables.filter((rule) => !isAdverb(rule)) }),
    ...(nominal ? [(now, range) => nominalizeCommit(now, rules, { range, before: options.before })] : []),
  ];
  /* 앞 단계에서 글자 수가 달라지면 이번에 수정한 부분(`options.range`)의 끝도 그만큼 옮깁니다. */
  let { range } = options;
  return steps.reduce(({ text: now, changes }, step) => {
    const next = step(now, range);
    if (range !== undefined) range = [range[0], range[1] + next.text.length - now.length];
    return { text: next.text, changes: [...changes, ...next.changes] };
  }, { text, changes: [] });
}

/* 도구 호출 하나에서 검사할 필드 값을 경로와 함께 모읍니다. */
export function toolFieldTexts(toolName, input, rules, which = 'chatToolFields') {
  const wanted = rules[which].get(toolName);
  if (wanted === undefined || wanted.size === 0) return [];
  const out = [];
  const walk = (value, path) => {
    if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${path}[${i}]`));
      return;
    }
    if (value === null || typeof value !== 'object') return;
    for (const [key, v] of Object.entries(value)) {
      const at = `${path}.${key}`;
      if (typeof v === 'string') {
        if (wanted.has(key) && v.trim().length > 0) out.push({ path: at, text: v });
        continue;
      }
      walk(v, at);
    }
  };
  walk(input, toolName);
  return out;
}

/* 도구 호출의 필드 값을 하나씩 검사합니다. 사용자에게 보여 주는 글과 agent에게 주는 prompt에서도 답변과 마찬가지로 `chat-advisory-rules`에 든 규칙에 걸린 표현을 경고로 보고합니다. Agent에게 주는 prompt에는 사용자가 준 글이나 이용자 공지에 담을 사실이 들어 있을 때가 많기 때문입니다. */
export function checkToolCall(toolName, input, rules, target = 'chat', options = {}) {
  const which = target === 'chat' ? 'chatToolFields' : 'agentToolFields';
  const problems = [];
  for (const { path, text } of toolFieldTexts(toolName, input, rules, which)) {
    for (const v of checkText(text, rules, target, { ...options, toolInput: true })) problems.push({ ...v, where: path });
  }
  return problems;
}

/* 보고 맨 아래에 붙이는 규칙 출처입니다. */
function sourceNote(rules) {
  if (rules.source === null) {
    return `  ${rules.reason}\n  그래서 금지 문자와 생성 표시만 검사했고 답변이면 금지 호칭을 썼는지와 영어로만 썼는지도 검사했습니다.`;
  }
  return `  규칙 문서: ${rules.source}`;
}

export function formatViolations(violations, rules, where) {
  const errors = blockingViolations(violations).length;
  const head = `한국어 검사: 오류 ${errors}건, 경고 ${violations.length - errors}건${where === undefined ? '' : ` (${where})`}`;
  const body = violations.map((v) => v.severity === 'warning'
    ? `  [${v.rule}] ${v.line}줄: ${v.detail} (경고: 문맥에 맞으면 수정하지 않아도 됩니다)`
    : `  [${v.rule}] ${v.line}줄: ${v.detail}`);
  return [head, ...body, sourceNote(rules)].join('\n');
}

export function formatToolViolations(problems, rules) {
  const head = `한국어 검사: 오류 ${problems.length}건 (이 도구에 넘긴 글)`;
  const body = problems.map((p) => `  [${p.rule}] ${p.where}: ${p.detail}`);
  return [head, ...body, sourceNote(rules)].join('\n');
}

/* `options.bot`은 `checkText`에 그대로 넘깁니다. */
export function checkFile(absPath, rules, projectRoot, forcedTarget, options = {}) {
  const rel = toProjectRelative(absPath, projectRoot) ?? absPath;
  const target = forcedTarget ?? targetForPath(rel, rules);
  if (target === null) return { rel, target: null, violations: [] };
  const violations = checkText(readFileSync(absPath, 'utf-8'), rules, target, { path: rel, bot: options.bot === true });
  return { rel, target, violations };
}

/* Git이 무시하는 파일을 제외합니다. Git repository가 아니거나 Git을 실행할 수 없으면 파일을 모두 돌려줍니다. */
function withoutGitIgnored(root, files) {
  const r = spawnSync('git', ['-C', root, 'check-ignore', '--stdin', '-z'], { input: files.join('\0'), encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) return files;
  const ignored = new Set(r.stdout.split('\0'));
  return files.filter((file) => !ignored.has(file));
}

/* `--all`을 주면 검사할 파일의 목록입니다. */
export function listCheckableFiles(root, rules) {
  const out = [];
  const skip = new Set(rules.sweepSkipDirs);
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory() && e.name.startsWith('.')) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (skip.has(e.name)) continue;
        walk(p);
        continue;
      }
      const rel = relative(root, p);
      if (isDocPath(rel) || isSourcePath(rel)) out.push(p);
    }
  };
  walk(root);
  return withoutGitIgnored(root, out).sort();
}
