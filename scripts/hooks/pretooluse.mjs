#!/usr/bin/env node
/* 도구를 실행하기 직전에 문체 규칙을 어긴 글을 차단하는 hook입니다. */
import { readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { isEntryPoint, projectRoot, rulesDocPath, toolRoot } from '../lib/paths.mjs';
import { loadRules, projectRulesResolver } from '../lib/rules.mjs';
import { GENERAL_READER_MARK, autoReplace, checkText, checkToolCall, formatToolViolations, formatViolations, blockingViolations, toolFieldTexts } from '../lib/check.mjs';
import { koreanCommentsOf } from '../lib/comments.mjs';
import { isGeneralReaderPath, targetForPath, toProjectRelative } from '../lib/targets.mjs';
import { blankQuoteRegions, stripCode, stripFences } from '../lib/text.mjs';
import { lastUserPrompt, needsSkill, needsWriter, skillRequest, writerRequest } from '../lib/skill.mjs';
import { describeChanges, wordsIn } from '../lib/replace.mjs';
import { wholeTextViolations } from '../lib/rules/composition.mjs';
import { punctuationViolations } from '../lib/rules/punctuation.mjs';
import { writeOut } from '../lib/output.mjs';

const PROJECT_ROOT = projectRoot();
const RULES_DOC = rulesDocPath(PROJECT_ROOT);

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

/* Claude에게 한 번에 보여 주는 경고는 이 건수까지입니다. 많으면 정작 고칠 것이 묻힙니다. */
const MAX_REVIEW_NOTES = 5;

/* 편집을 적용한 뒤의 파일 내용을 돌려줍니다. 파일이 없거나 읽지 못하면 이번에 쓰는 글을 돌려줍니다. MultiEdit이면 편집마다 쓴 새 문자열을 이어 붙인 글입니다. */
export function resultOfEdit(toolName, toolInput, filePath) {
  if (toolName === 'Write') return toolInput.content ?? '';
  if (toolName === 'NotebookEdit') return toolInput.new_source ?? '';

  let current;
  try {
    current = readFileSync(filePath, 'utf-8');
  } catch {
    return writtenText(toolName, toolInput);
  }

  const edits =
    toolName === 'MultiEdit' && Array.isArray(toolInput.edits)
      ? toolInput.edits
      : [{ old_string: toolInput.old_string, new_string: toolInput.new_string, replace_all: toolInput.replace_all }];

  let text = current;
  for (const edit of edits) {
    const from = edit.old_string ?? '';
    const to = edit.new_string ?? '';
    if (from === '' || !text.includes(from)) return to;
    /* `replace_all`이든 아니든 `String.replace`는 쓰지 않습니다. `String.replace`는 새 문자열의 달러 기호를 치환 패턴으로 해석하기 때문입니다. */
    if (edit.replace_all === true) {
      text = text.split(from).join(to);
      continue;
    }
    const at = text.indexOf(from);
    text = text.slice(0, at) + to + text.slice(at + from.length);
  }
  return text;
}

/* 이번 도구 호출로 파일에 새로 쓰는 글입니다. */
export function writtenText(toolName, toolInput) {
  if (toolName === 'Write') return toolInput.content ?? '';
  if (toolName === 'NotebookEdit') return toolInput.new_source ?? '';
  if (toolName === 'MultiEdit' && Array.isArray(toolInput.edits)) return toolInput.edits.map((edit) => edit.new_string ?? '').join('\n');
  return toolInput.new_string ?? '';
}

/* 지금 디스크에 있는 파일 내용입니다. 파일이 없거나 읽지 못하면 null입니다. */
function currentText(filePath) {
  try {
    return readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

/* 파일에 쓸 글에서 정해진 낱말을 바꾼 도구 입력입니다. 편집하기 전에도 있던 줄은 그대로 둡니다. */
export function replacedFileInput(toolName, toolInput, before, rules, target, path) {
  const changes = [];
  /* 일반 독자용 표시 줄은 이번에 고친 부분에 없을 수 있으므로 편집하기 전의 파일도 봅니다. */
  const generalReader = isGeneralReaderPath(path, rules) || (target === 'doc' && [before, toolInput.content].some((text) => typeof text === 'string' && GENERAL_READER_MARK.test(stripCode(text))));
  const fix = (text, old) => {
    if (typeof text !== 'string') return text;
    const fixed = autoReplace(text, rules, target, { path, generalReader, before: old ?? undefined });
    changes.push(...fixed.changes);
    return fixed.text;
  };
  /* 고친 부분만 보면 그 부분이 코드 블록 안에 있는지 알 수 없습니다. 그래서 편집을 적용한 파일 내용을 만든 뒤 고친 부분의 낱말만 바꿉니다. */
  let current = before;
  const fixEdit = (edit) => {
    const old = edit.old_string ?? '';
    const at = typeof current === 'string' && old !== '' ? current.indexOf(old) : -1;
    if (at === -1 || typeof edit.new_string !== 'string') return fix(edit.new_string, old);
    const tail = current.slice(at + old.length);
    const whole = current.slice(0, at) + edit.new_string + tail;
    const fixed = autoReplace(whole, rules, target, { path, generalReader, before: current, range: [at, at + edit.new_string.length] });
    changes.push(...fixed.changes);
    const text = fixed.text.slice(at, fixed.text.length - tail.length);
    current = edit.replace_all === true ? current.split(old).join(text) : fixed.text;
    return text;
  };
  const input = { ...toolInput };
  if (toolName === 'Write') input.content = fix(toolInput.content, before);
  else if (toolName === 'NotebookEdit') input.new_source = fix(toolInput.new_source, null);
  else if (toolName === 'MultiEdit' && Array.isArray(toolInput.edits)) input.edits = toolInput.edits.map((edit) => ({ ...edit, new_string: fixEdit(edit) }));
  else input.new_string = fixEdit(toolInput);
  return { input: changes.length > 0 ? input : toolInput, changes };
}

/* Commit 메시지(`commit`)나 PR과 issue에 올릴 글(`post`)이 든 명령에서 정해진 낱말을 바꿉니다. Commit 메시지에서는 문장 끝도 `~함`으로 바꿉니다. 바꾸기 전의 줄을 명령에서 글자 그대로 찾지 못하면 그 줄은 건너뜁니다. 바꾼 글의 줄 수가 바꾸기 전과 다르면 명령의 어느 자리를 바꿔야 하는지 알 수 없으므로 그 글은 바꾸지 않습니다. 줄을 잘못 짝지으면 메시지의 일부가 따옴표 밖으로 나가 shell 명령으로 실행될 수 있기 때문입니다. */
export function replacedCommand(command, texts, rules, target = 'commit') {
  const changes = [];
  let out = command;
  for (const text of texts) {
    const before = text.split('\n');
    const lines = autoReplace(text, rules, target).text.split('\n');
    if (lines.length !== before.length) continue;
    let start = 0;
    before.forEach((line, i) => {
      const range = [start, start + line.length];
      start = range[1] + 1;
      const at = line.trim() === '' || line === lines[i] ? -1 : out.indexOf(line);
      if (at === -1) return;
      out = out.slice(0, at) + lines[i] + out.slice(at + line.length);
      changes.push(...autoReplace(text, rules, target, { range }).changes);
    });
  }
  return { command: out, changes };
}

/* 질문과 파일 설명처럼 사용자에게 보여 주는 필드에서 정해진 낱말을 바꾼 도구 입력입니다. */
export function replacedFields(toolName, toolInput, rules, request) {
  const wanted = rules.chatToolFields.get(toolName) ?? new Set();
  const changes = [];
  const walk = (value, key) => {
    if (typeof value === 'string') {
      if (!wanted.has(key)) return value;
      const fixed = autoReplace(value, rules, 'chat', { request, toolInput: true });
      changes.push(...fixed.changes);
      return fixed.text;
    }
    if (Array.isArray(value)) return value.map((item) => walk(item, key));
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, walk(item, name)]));
  };
  const input = walk(toolInput, '');
  return { input: changes.length > 0 ? input : toolInput, changes };
}

/*
 * 검사할 산문만 남긴 글입니다. 소스 파일에서는 주석 밖을, 문서에서는 인용 구간을 공백으로 바꾸고 어느 쪽이든 코드 블록도 공백으로 바꿉니다. 줄을 지우지 않으므로 줄 수는 그대로입니다.
 * 인라인 코드는 남겨 두고 검사기(`checkText`)가 가리게 합니다. 검사기는 가리기 전의 글도 함께 보고 낱말이 첫머리에 있는지 판단합니다. 여기에서 미리 공백으로 바꾸면 검사기가 줄이나 문장의 첫머리에 쓴 인라인 코드 바로 뒤의 낱말을 첫머리로 잘못 봅니다.
 */
function proseLinesOf(text, target, path, rules) {
  const normalized = text.normalize('NFC');
  if (target === 'comment') return stripFences(koreanCommentsOf(normalized, path)).split('\n');
  const prose = target === 'doc' ? blankQuoteRegions(normalized, rules.quoteMarker) : normalized;
  return stripFences(prose).split('\n');
}

/* 편집 전과 후의 글에서 앞에서부터 같은 줄과 뒤에서부터 같은 줄을 제외하고 남은 줄을 바뀐 줄로 봅니다. 들여쓰기나 줄 끝 공백만 다른 줄은 같은 줄로 봅니다. */
function changedRange(beforeLines, afterLines) {
  const same = (i, j) => beforeLines[i].trim() === afterLines[j].trim();
  let head = 0;
  while (head < beforeLines.length && head < afterLines.length && same(head, head)) head += 1;
  let tail = 0;
  while (
    tail < beforeLines.length - head &&
    tail < afterLines.length - head &&
    same(beforeLines.length - 1 - tail, afterLines.length - 1 - tail)
  ) tail += 1;
  return { head, beforeEnd: beforeLines.length - tail, afterEnd: afterLines.length - tail };
}

/* `from`부터 `to` 앞까지의 줄이 든 문단만 남기고 나머지 줄은 비웁니다. 줄을 넣거나 지우기만 해서 `from`과 `to`가 같으면 그 자리를 둘러싼 문단을 남깁니다. 줄 번호는 파일 그대로입니다. */
function paragraphsAround(lines, from, to) {
  let start = from;
  while (start > 0 && lines[start - 1].trim() !== '') start -= 1;
  let end = to;
  while (end < lines.length && lines[end].trim() !== '') end += 1;
  return lines.map((line, i) => (i >= start && i < end ? line : '')).join('\n');
}

/* 일반 독자가 읽는 글인지 봅니다. 문단이나 바뀐 줄만 떼어 검사하면 파일 첫머리의 표시 줄이 빠지므로 파일 전체의 산문으로 미리 정합니다. 기준은 검사기(`checkText`)와 같습니다. */
function generalReaderProse(lines, target, path, rules) {
  return isGeneralReaderPath(path, rules) || (target === 'doc' && GENERAL_READER_MARK.test(lines.join('\n')));
}

/*
 * 두 위반이 같은 위반인지 비교할 때 쓰는 키입니다. 규칙 이름과 설명에서 큰따옴표로 감싼 말(찾은 표현과 대신 쓸 말)만 씁니다.
 * 같은 위반이어도 검사한 범위에 따라 설명 끝에 붙거나 빠지는 문장이 있습니다. 처음 나온 음차에만 붙이는 안내가 그런 예입니다. 따라서 설명 전체는 쓰지 않습니다. 큰따옴표로 감싼 말이 없을 때만 설명 전체를 씁니다.
 * 다만, 규칙이 비교할 값(`key`)을 따로 돌려주면 설명 대신 그 값을 씁니다. `colon` 규칙은 설명에 인라인 코드가 든 이름표를 보여 주므로 인라인 코드를 공백으로 바꾼 이름표를 따로 돌려줍니다.
 */
function violationKey(v) {
  const quoted = v.detail.match(/"(?:[^"\\]|\\.)*"/g);
  return `${v.rule}\n${v.key ?? (quoted === null ? v.detail : quoted.join('\n'))}`;
}

/* `found` 가운데 `known`에 없는 위반을 돌려줍니다. 키가 같은 위반이 여럿이면 개수까지 비교합니다. */
function unmatched(found, known) {
  const left = new Map();
  for (const v of known) left.set(violationKey(v), (left.get(violationKey(v)) ?? 0) + 1);
  return found.filter((v) => {
    const key = violationKey(v);
    const count = left.get(key) ?? 0;
    if (count === 0) return true;
    left.set(key, count - 1);
    return false;
  });
}

/*
 * 이번 편집으로 바뀐 문단에 새로 발생한 경고를 찾아 그 가운데 review-rules에 든 규칙의 경고만 돌려줍니다.
 * 비교하기 전에 파일 전체에서 가릴 곳을 공백으로 바꿉니다. 소스 파일이면 주석 밖의 코드를, 문서면 인용 구간을 가리고 어느 쪽이든 코드 블록도 가립니다.
 * 그래서 고친 부분에 주석 표시나 코드 블록을 여닫는 줄이 없어도 주석 안의 글은 검사하고 코드 블록 안의 글은 건너뜁니다.
 * 같은 규칙에 걸린 같은 표현이 바뀌기 전 문단에도 있으면 알리지 않습니다.
 * 문장 길이나 목록처럼 글 전체를 봐야 알 수 있는 규칙은 문서 파일 전체에 적용하고 소스 파일에는 적용하지 않습니다. 편집하기 전의 파일에서도 같은 규칙의 경고가 나왔으면 알리지 않습니다.
 * `comma-after-connective`는 연결 어미 뒤에 찍은 쉼표의 빈도를 계산하는 규칙입니다. 문단만 떼어 계산하면 파일 전체에서는 한도를 넘지 않는 글도 경고하므로 문서에서는 파일 전체로 계산합니다. 소스 파일에서는 바뀐 주석만 계산합니다.
 */
export function reviewNotes(before, after, rules, target, path) {
  const wanted = new Set(rules.reviewRules ?? []);
  if (wanted.size === 0) return [];
  const byFile = (rule) => target !== 'comment' && rule === 'comma-after-connective';
  const beforeLines = proseLinesOf(before, target, path, rules);
  const afterLines = proseLinesOf(after, target, path, rules);
  const { head, beforeEnd, afterEnd } = changedRange(beforeLines, afterLines);
  /* 주석 밖의 코드와 코드 블록은 이미 가렸으므로 남은 글은 문서(`doc`) 규칙으로 검사합니다. */
  const pick = (lines, end) =>
    checkText(paragraphsAround(lines, head, end), rules, 'doc', { generalReader: generalReaderProse(lines, target, path, rules), comment: target === 'comment', part: true })
      .filter((v) => v.severity === 'warning' && wanted.has(v.rule) && !byFile(v.rule));
  const added = pick(afterLines, afterEnd);
  const inParagraphs = added.length === 0 ? [] : unmatched(added, pick(beforeLines, beforeEnd));

  const advisory = new Set(rules.advisoryRules ?? []);
  const pickWhole = (lines) => {
    if (target === 'comment') return [];
    /* `checkText`를 거치지 않고 규칙 함수를 바로 호출하므로 인라인 코드를 여기에서 가립니다. */
    const text = stripCode(lines.join('\n'));
    return [...wholeTextViolations(text, rules), ...punctuationViolations(text, rules).filter((v) => byFile(v.rule))].filter((v) => wanted.has(v.rule) && advisory.has(v.rule));
  };
  const whole = pickWhole(afterLines);
  const known = new Set(whole.length === 0 ? [] : pickWhole(beforeLines).map((v) => v.rule));
  return [...inParagraphs, ...whole.filter((v) => !known.has(v.rule))].sort((a, b) => a.line - b.line);
}

/* `lines`에서 `from`부터 `to` 앞까지의 줄 가운데 `others`에 없는 줄만 남기고 나머지 줄은 비웁니다. 내용이 같은 줄이 여럿이면 개수까지 비교합니다. 줄 번호는 파일 그대로입니다. */
function linesNotIn(lines, from, to, others) {
  const left = new Map();
  for (const line of others) left.set(line.trim(), (left.get(line.trim()) ?? 0) + 1);
  return lines
    .map((line, i) => {
      if (i < from || i >= to) return '';
      const count = left.get(line.trim()) ?? 0;
      if (count === 0) return line;
      left.set(line.trim(), count - 1);
      return '';
    })
    .join('\n');
}

/*
 * 이번 편집으로 새로 발생한 오류를 돌려줍니다. 편집 전 파일(`before`)이 null이면 새 파일로 보고 편집한 뒤 파일 전체의 오류를 모두 돌려줍니다.
 * 기존 파일에서는 두 가지 오류를 새로 발생한 오류로 봅니다.
 * 첫째는 바뀐 줄에서 새로 나온 오류입니다. 편집 전과 후의 산문에서 바뀐 줄만 남겨 각각 검사하고 편집 뒤에만 나온 오류를 고릅니다. 내용이 같은 줄은 자리를 옮겼어도 바뀐 줄로 보지 않습니다. 바뀌지 않은 줄에 같은 오류가 있어도 바뀐 줄의 오류는 차단합니다.
 * 둘째는 편집 전 파일에서 한 건도 나오지 않던 규칙의 오류입니다. 일반 독자용 표시 줄을 지워 발생한 오류와 코드 블록 안에 쓴 오류는 바뀐 줄의 산문만 검사해서는 찾지 못하므로 파일 전체를 비교해 찾습니다.
 * 편집 전부터 있던 오류는 차단하지 않으므로 예전 표기가 남은 파일도 고칠 수 있습니다. 다만, 편집 전 줄에 있던 오류와 같은 오류가 그 줄을 고친 자리에 하나 더 발생하면 차단하지 못합니다. IT 용어 표처럼 같은 표현은 처음 나온 곳 하나만 보고하는 규칙이 많기 때문입니다.
 */
export function newErrors(before, after, rules, target, path) {
  const errorsOf = (text) => blockingViolations(checkText(text, rules, target, { path }));
  const found = errorsOf(after);
  if (found.length === 0 || before === null) return found;

  const beforeLines = proseLinesOf(before, target, path, rules);
  const afterLines = proseLinesOf(after, target, path, rules);
  const { head, beforeEnd, afterEnd } = changedRange(beforeLines, afterLines);
  /* 주석 밖의 코드와 코드 블록은 이미 가렸으므로 남은 글은 문서(`doc`) 규칙으로 검사합니다. */
  const errorsIn = (lines, end, others) =>
    blockingViolations(checkText(linesNotIn(lines, head, end, others), rules, 'doc', { generalReader: generalReaderProse(lines, target, path, rules), comment: target === 'comment', part: true }));
  const added = errorsIn(afterLines, afterEnd, beforeLines.slice(head, beforeEnd));
  const onChangedLines = added.length === 0 ? [] : unmatched(added, errorsIn(beforeLines, beforeEnd, afterLines.slice(head, afterEnd)));

  const oldRules = new Set(errorsOf(before).map((v) => v.rule));
  const seen = new Set();
  return [...onChangedLines, ...found.filter((v) => !oldRules.has(v.rule))]
    .filter((v) => {
      const key = `${violationKey(v)}\n${v.line}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.line - b.line);
}

/* Shell에 그대로 붙여 넣을 수 있게 필요하면 경로를 작은따옴표로 감쌉니다. */
const shellQuote = (s) => (/^[\w./-]+$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`);

export function formatReviewNotes(notes, where, checker = 'check-korean.mjs') {
  const shown = notes.slice(0, MAX_REVIEW_NOTES);
  const head =
    `이번에 ${where}에 쓴 문단에서 한국어 검사 경고 ${notes.length}건이 나왔습니다. 파일 쓰기는 차단하지 않았습니다. ` +
    '어색한 표현만 수정하고 문맥에 맞는 표현은 수정하지 마십시오. 수정했는지는 답변에 적지 마십시오.';
  const body = shown.map((v) => `  [${v.rule}] ${v.line}줄: ${v.detail}`);
  const rest = notes.length > shown.length
    ? [`  나머지 ${notes.length - shown.length}건은 \`node ${shellQuote(checker)} --file ${shellQuote(where)}\` 명령으로 확인하십시오.`]
    : [];
  return [head, ...body, ...rest].join('\n');
}

/* Heredoc을 여는 표시입니다. 끝을 알리는 이름은 두 번째 capture group에 담깁니다. */
const HEREDOC_OPEN = /<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1/y;

/* `from`부터 heredoc 본문을 차례로 건너뛰고 마지막 본문을 닫는 줄의 끝 위치를 돌려줍니다. */
function skipHeredocBodies(command, from, names) {
  let at = from;
  while (names.length > 0) {
    const end = new RegExp(`^[\\t ]*${names.shift()}[\\t ]*$`, 'm').exec(command.slice(at));
    if (end === null) return command.length;
    at += end.index + end[0].length;
  }
  return at;
}

/*
 * Bash 명령을 따옴표 밖의 `&&`, `||`, `;`, `|`, 줄바꿈에서 명령 단위로 나눕니다.
 * 따옴표 안과 heredoc 본문에서는 나누지 않습니다. 그래서 echo로 출력하는 글이나 heredoc으로 파일에 쓰는 글 속의 명령은 실제로 실행하는 명령으로 보지 않습니다.
 */
export function commandSegments(command) {
  if (typeof command !== 'string') return [];
  const out = [];
  const pending = [];
  let quote = null;
  let start = 0;
  const cut = (end, next) => {
    if (command.slice(start, end).trim().length > 0) out.push(command.slice(start, end));
    start = next;
  };
  let i = 0;
  while (i < command.length) {
    const c = command[i];
    if (quote === "'") {
      if (c === "'") quote = null;
      i += 1;
      continue;
    }
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '\n' && pending.length > 0) {
      i = skipHeredocBodies(command, i + 1, pending);
      continue;
    }
    HEREDOC_OPEN.lastIndex = i;
    const open = c === '<' ? HEREDOC_OPEN.exec(command) : null;
    if (open !== null) {
      pending.push(open[2]);
      i += open[0].length;
      continue;
    }
    if (quote === '"') {
      if (c === '"') quote = null;
      i += 1;
      continue;
    }
    if (c === "'" || c === '"') quote = c;
    else if (c === '\n' || c === ';') cut(i, i + 1);
    else if (c === '&' && command[i + 1] === '&') {
      cut(i, i + 2);
      i += 1;
    } else if (c === '|') {
      const width = command[i + 1] === '|' ? 2 : 1;
      cut(i, i + width);
      i += width - 1;
    }
    i += 1;
  }
  cut(command.length, command.length);
  return out;
}

/*
 * Option 하나의 값입니다. Claude Code는 여러 줄 메시지를 `"$(cat <<'EOF' ... EOF\n)"`로 넘깁니다. 이 형태에서는 heredoc 본문을 값으로 읽습니다.
 * 그 밖에는 ANSI-C 따옴표(`$'...'`), 큰따옴표, 작은따옴표로 감싼 값과 따옴표 없이 쓴 낱말 하나를 읽습니다.
 * 들여쓰기와 줄 끝 공백은 `[\t ]`로만 잡습니다. `\s`처럼 줄바꿈까지 잡으면 닫히지 않은 heredoc에서 backtracking이 크게 증가합니다.
 */
const OPTION_VALUE = String.raw`(?:"\$\(cat[ \t]+<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n([\s\S]*?)\n[\t ]*\2[\t ]*(?:\n[\t ]*)?\)"|\$'((?:[^'\\]|\\[\s\S])*)'|"((?:[^"\\]|\\[\s\S])*)"|'([^']*)'|(\S+))`;

/* ANSI-C 따옴표 안의 escape 문자를 풉니다. */
const unescapeAnsiC = (s) => s.replace(/\\(.)/gs, (_, ch) => ({ n: '\n', t: '\t' })[ch] ?? ch);

/* 큰따옴표로 감싼 값이나 따옴표 없이 쓴 값에서 shell이 풀었을 escape 문자를 풉니다. Backslash로 이은 줄은 붙이고 글자 그대로 쓴 `\n`도 줄바꿈으로 바꿉니다. */
const unescapeShell = (s) => s.replace(/\\\n/g, '').replace(/\\(["'\\$`])/g, '$1').replace(/\\n/g, '\n');

/*
 * 명령 하나에서 option 값을 모두 뽑습니다. 짧은 option은 `-m메시지`처럼 값을 붙여 써도 읽습니다.
 * 긴 option은 이름 뒤에 `=`, 공백, 따옴표, `$`가 올 때만 읽습니다. 그래야 `--body-file`처럼 `--body`로 시작하는 다른 option을 `--body`로 잘못 읽지 않습니다.
 */
function optionValues(segment, { short, long }) {
  const re = new RegExp(String.raw`(?:^|\s)(?:${short}|(?:${long})(?=[=\s"'$]))(?:=|[ \t]*)${OPTION_VALUE}`, 'g');
  const out = [];
  for (const m of segment.matchAll(re)) {
    const value = m[3] ?? (m[4] !== undefined ? unescapeAnsiC(m[4]) : m[6] ?? unescapeShell(m[5] ?? m[7] ?? ''));
    if (value.trim().length > 0) out.push(value);
  }
  return out;
}

/* `-F -`나 `--body-file -`처럼 표준 입력으로 받은 글이면 명령에 딸린 heredoc 본문을 돌려줍니다. */
function stdinBodies(segment) {
  if (!/(?:^|\s)(?:-F|--file|--body-file)(?:[ \t]+|=)-(?=\s|$)/.test(segment)) return [];
  const bodies = [];
  for (const m of segment.matchAll(/<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n([\s\S]*?)\n[\t ]*\2[\t ]*(?:\n|$)/g)) {
    if (m[3].trim().length > 0) bodies.push(m[3]);
  }
  return bodies;
}

/* `git commit` 명령입니다. `git -C <경로> commit`처럼 git 전역 option을 앞에 둔 형태도 봅니다. */
const GIT_COMMIT = /^\s*(?:\w+=\S*\s+)*git(?:\s+(?:-[Cc]\s+\S+|--[\w-]+(?:=\S+)?|-[A-Za-z]+))*\s+commit\b/;

/* PR과 issue에 글을 올리는 `gh` 명령입니다. `new`는 `create`의 별칭입니다. */
const GH_POST = /^\s*(?:\w+=\S*\s+)*gh\s+(?:pr|issue)\s+(?:create|new|edit|comment|review)\b/;

/* PR을 merge하는 `gh` 명령입니다. 여기에 적은 제목과 본문은 merge할 때 만드는 commit의 메시지가 됩니다. */
const GH_MERGE = /^\s*(?:\w+=\S*\s+)*gh\s+pr\s+merge\b/;

/* `gh` 명령에 적은 제목과 본문입니다. `--body-file`로 넘긴 파일은 읽지 않습니다. */
const ghTexts = (segment) => [...optionValues(segment, { short: '-[tb]', long: '--title|--body|--subject' }), ...stdinBodies(segment)];

/* `git commit`과 `gh pr merge` 명령에서 commit 메시지를 모두 뽑습니다. `-am`처럼 다른 option과 붙여 쓴 `-m`, `--trailer` 값, 표준 입력으로 넘긴 메시지도 봅니다. */
export function commitMessagesIn(command) {
  return commandSegments(command).flatMap((segment) => {
    if (GH_MERGE.test(segment)) return ghTexts(segment);
    if (!GIT_COMMIT.test(segment)) return [];
    return [...optionValues(segment, { short: '-[A-Za-z]*m', long: '--message|--trailer' }), ...stdinBodies(segment)];
  });
}

/* `gh` 명령으로 PR이나 issue에 올리는 제목, 설명, comment를 뽑습니다. */
export function pullRequestTextsIn(command) {
  return commandSegments(command).filter((segment) => GH_POST.test(segment)).flatMap(ghTexts);
}

/* Heredoc 본문을 지웁니다. */
function stripHeredocBodies(command) {
  return command.replace(/<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[\s\S]*?^\s*\2\s*$/gm, '<<$2');
}

/* Shell 명령이 쓰려는 파일 가운데 검사하는 파일의 경로를 찾습니다. 규칙 문서를 따로 둔 하위 프로젝트의 파일이면 그 프로젝트의 규칙으로 검사할 파일인지 정합니다. */
export function shellWritePaths(command, rules, projectRoot, cwd) {
  if (typeof command !== 'string' || command.length === 0) return [];
  const text = stripHeredocBodies(command);
  const candidates = new Set();
  const rulesFor = projectRulesResolver(projectRoot, rules);

  /* 1) `>`, `>>` redirection입니다. */
  for (const m of text.matchAll(/(?:^|[\s;&|(])\d?>>?\s*(?!&)(['"]?)([^\s;&|()<>'"]+)\1/g)) {
    candidates.add(m[2]);
  }

  /* 2) `tee`입니다. */
  for (const m of text.matchAll(/\btee\b((?:\s+-{1,2}[A-Za-z-]+)*)\s+(['"]?)([^\s;&|()<>'"]+)\2/g)) {
    candidates.add(m[3]);
  }

  /* 3) `sed -i`, `perl -i`처럼 파일을 바로 고치는 명령입니다. */
  for (const m of text.matchAll(/\b(?:sed|perl)\b([^;&|]*)/g)) {
    const rest = m[1] ?? '';
    if (!/(?:^|\s)-i/.test(rest)) continue;
    for (const token of rest.split(/\s+/)) {
      if (token.length === 0 || token.startsWith('-')) continue;
      candidates.add(token.replace(/^['"]|['"]$/g, ''));
    }
  }

  const out = [];
  for (const raw of candidates) {
    if (raw.length === 0) continue;
    /* Shell이 확장할 문자가 남아 있으면 건너뜁니다. */
    if (/[$`~*?]/.test(raw)) continue;
    const path = resolve(cwd ?? projectRoot, raw);
    const rel = toProjectRelative(path, projectRoot);
    if (rel === null) continue;
    const own = rulesFor(path);
    if (targetForPath(toProjectRelative(path, own.root), own.rules) === null) continue;
    out.push(rel);
  }
  return out;
}

function deny(reason) {
  writeOut(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  );
  process.exit(0);
}

/* 도구 호출을 차단하지 않고 Claude에게 내용을 전하거나 도구 입력을 바꿉니다. `permissionDecision`을 넣지 않으므로 사용자 승인 절차는 그대로입니다. */
function pass({ context = '', updatedInput } = {}) {
  if (context === '' && updatedInput === undefined) process.exit(0);
  writeOut(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        ...(updatedInput === undefined ? {} : { updatedInput }),
        ...(context === '' ? {} : { additionalContext: context }),
      },
    }),
  );
  process.exit(0);
}

/* 바꾼 낱말이 있으면 바꾼 입력과 안내를 `pass`에 넘길 꼴로 만듭니다. */
const changed = ({ changes }, updatedInput, where) => (changes.length === 0 ? {} : { updatedInput, context: describeChanges(changes, where) });

function readStdin() {
  try {
    return readFileSync(0, 'utf-8');
  } catch {
    return '';
  }
}

function run() {
  let input;
  try {
    input = JSON.parse(readStdin());
  } catch {
    process.exit(0);
  }
  const toolName = input.tool_name ?? '';
  const ti = input.tool_input ?? {};
  const rules = loadRules(RULES_DOC);

  /*
   * Claude가 이 session에서 한국어를 쓰기 전에 skill을 호출했는지 봅니다.
   * `writerText`를 주면 그 글의 한글이 기준 이상일 때 작성 agent에게 맡겼는지 먼저 봅니다. 질문과 계획처럼 대화에 쓰는 글에는 주지 않습니다.
   */
  const requireSkill = (text, retry, writerText = null) => {
    const context = { text, rules, projectRoot: PROJECT_ROOT, transcriptPath: input.transcript_path, agentId: input.agent_id };
    if (writerText !== null && needsWriter({ ...context, text: writerText })) {
      deny(writerRequest(rules.writerAgent, rules.writerAgentMinHangul, retry));
    }
    if (needsSkill(context)) deny(skillRequest(rules.writingSkill, retry));
  };

  /* 1) 사람이 읽을 산문을 담는 도구입니다. */
  if (rules.chatToolFields.has(toolName)) {
    requireSkill(toolFieldTexts(toolName, ti, rules).map((field) => field.text).join('\n'), '다시 시도하십시오.');
    const request = lastUserPrompt(input.transcript_path);
    const keep = wordsIn(request, rules);
    /* 계획과 auto mode에서 넘긴 글은 바꾸지 않습니다. 계획은 Claude Code가 파일에서 다시 읽으므로 입력을 바꿔도 반영되지 않습니다. Auto mode에서는 입력을 바꾼 질문이 거부될 수 있습니다. */
    const fixed = toolName === 'ExitPlanMode' || input.permission_mode === 'auto' ? { input: ti, changes: [] } : replacedFields(toolName, ti, rules, request);
    const problems = blockingViolations(checkToolCall(toolName, fixed.input, rules, 'chat', { keep }));
    if (problems.length === 0) pass(changed(fixed, fixed.input, '도구에 넘긴 글'));
    deny(formatToolViolations(problems, rules));
  }

  /* 2) Agent가 읽을 산문을 담는 도구입니다. */
  if (rules.agentToolFields.has(toolName)) {
    const problems = blockingViolations(checkToolCall(toolName, ti, rules, 'doc'));
    if (problems.length === 0) process.exit(0);
    deny(formatToolViolations(problems, rules));
  }

  /* 3) `git commit`이나 `gh pr merge`로 남기는 commit 메시지와 `gh`로 PR이나 issue에 올리는 글입니다. 새로 쓰는 글이므로 글 전체를 검사합니다. */
  if (toolName === 'Bash') {
    const asCommit = replacedCommand(ti.command, commitMessagesIn(ti.command), rules, 'commit');
    const asPost = replacedCommand(asCommit.command, pullRequestTextsIn(asCommit.command), rules, 'post');
    const fixed = { command: asPost.command, changes: [...asCommit.changes, ...asPost.changes] };
    const messages = commitMessagesIn(fixed.command);
    const posts = pullRequestTextsIn(fixed.command);
    const posted = [...messages, ...posts].join('\n');
    requireSkill(posted, messages.length > 0 ? '다시 commit하십시오.' : '명령을 다시 실행하십시오.', posted);
    const written = [[messages, 'commit', 'commit 메시지'], [posts, 'post', 'PR이나 issue에 올릴 글']].filter(([texts]) => texts.length > 0);
    for (const [texts, target, where] of written) {
      const problems = texts.flatMap((text) => blockingViolations(checkText(text, rules, target)));
      if (problems.length > 0) deny(formatViolations(problems, rules, where));
    }

    /* Shell 명령으로 쓰는 파일입니다. */
    const writes = shellWritePaths(ti.command, rules, PROJECT_ROOT, input.cwd);
    if (writes.length > 0) {
      deny(
        `Shell 명령으로 검사 대상 파일에 쓰려 했습니다.\n파일: ${writes.join(', ')}\n\n` +
          '이 hook은 shell 명령이 무엇을 쓸지 미리 알 수 없어서 쓰려는 글을 검사하지 못합니다.\n' +
          'Write나 Edit 도구로 다시 쓰십시오. 두 도구로 쓰는 내용은 쓰기 직전에 검사합니다.\n' +
          `검사하지 않는 경로에는 shell 명령으로 써도 됩니다. 어떤 파일을 검사할지는 확장자와 규칙 문서(${RULES_DOC})에 적힌 경로 pattern으로 정합니다.` +
          (process.env.KOREAN_STYLE_RULES
            ? ''
            : '\n규칙 문서를 따로 둔 하위 프로젝트의 파일은 그 하위 프로젝트의 규칙 문서에 적힌 경로 pattern으로 검사할지 정합니다.'),
      );
    }
    pass(changed(fixed, { ...ti, command: fixed.command }, written.map(([, , where]) => where).join('와 ')));
  }

  /* 4) 파일 쓰기입니다. */
  if (!FILE_TOOLS.has(toolName)) process.exit(0);
  const filePath = ti.file_path ?? ti.notebook_path ?? '';
  if (filePath.length === 0) process.exit(0);

  /* 프로젝트 밖의 파일은 검사하지 않습니다. */
  const rel = toProjectRelative(filePath, PROJECT_ROOT);
  if (rel === null) process.exit(0);

  /*
   * 규칙 문서를 따로 둔 하위 프로젝트의 파일이면 그 프로젝트의 규칙으로 검사하고 경로 pattern도 그 프로젝트의 root directory를 기준으로 맞춰 봅니다.
   * Skill과 작성 agent를 요구하는 규칙은 Claude가 이 session에서 일하는 방식에 관한 규칙이므로 하위 프로젝트의 파일에서도 session 프로젝트의 규칙으로 요구할지 정합니다.
   */
  const own = projectRulesResolver(PROJECT_ROOT, rules)(filePath);
  const ownRel = toProjectRelative(filePath, own.root);
  const target = targetForPath(ownRel, own.rules);
  if (target === null) process.exit(0);
  /* 작성 agent는 코드를 쓰지 않습니다. 따라서 소스 파일에서는 주석에 든 한글의 글자 수만 계산해 작성 agent를 요구할지 정합니다. */
  const written = writtenText(toolName, ti);
  requireSkill(written, '다시 쓰십시오.', target === 'comment' ? koreanCommentsOf(written, ownRel) : written);

  /*
   * 기존 파일을 고치거나 덮어쓰면 편집 전 파일과 비교해 이번 편집으로 새로 발생한 오류만 차단합니다.
   * 새 파일을 만드는 Write처럼 편집 전 파일이 없거나 읽지 못하면 쓰는 글 전체를 검사합니다. NotebookEdit 도구로 쓰는 셀도 셀 전체를 검사합니다.
   */
  const before = toolName === 'NotebookEdit' ? null : currentText(filePath);
  const fixed = replacedFileInput(toolName, ti, before, own.rules, target, ownRel);
  const after = resultOfEdit(toolName, fixed.input, filePath);
  const violations = newErrors(before, after, own.rules, target, ownRel);
  if (violations.length > 0) deny(formatViolations(violations, own.rules, `${rel}, --target ${target}`));

  /* 새로 발생한 오류가 없으면 이번에 바뀐 문단에 새로 발생한 경고를 찾아 그 가운데 review-rules에 든 규칙의 경고만 Claude에게 알립니다. NotebookEdit 도구로 셀을 고칠 때는 바뀌기 전 셀과 비교하지 않습니다. */
  const notes = reviewNotes(before ?? '', after, own.rules, target, ownRel);
  const update = changed(fixed, fixed.input, rel);
  /* 검사기 경로는 설치한 프로젝트에서 `.korean-style/scripts/check-korean.mjs`가 됩니다. */
  const checker = relative(PROJECT_ROOT, join(toolRoot(), 'scripts', 'check-korean.mjs')).split(sep).join('/');
  pass({ ...update, context: [update.context, notes.length > 0 ? formatReviewNotes(notes, rel, checker) : ''].filter(Boolean).join('\n') });
}

/* 직접 실행할 때만 동작합니다. */
const invokedDirectly = isEntryPoint(import.meta.url);
if (invokedDirectly) {
  try {
    run();
  } catch {
    /* 예외가 발생하면 통과시킵니다. */
    process.exit(0);
  }
}
