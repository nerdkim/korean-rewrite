/* Claude가 한국어를 쓰기 전에 이 session에서 규칙 문서에 적힌 skill을 호출했는지 확인합니다. */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/* Skill을 호출하지 않아 hook이 차단할 때 넣는 문구입니다. 같은 요청에서 차단한 횟수를 집계할 때도 씁니다. */
export const SKILL_MISSING = 'skill을 호출하지 않았습니다';

/* Hook이 같은 요청에서 이만큼 차단했는데도 Claude가 skill을 호출하지 않으면 hook은 Skill 도구를 사용할 수 없는 환경으로 보고 더는 차단하지 않습니다. */
export const MAX_SKILL_DENIALS = 2;

/* 글에 든 한글 음절 수입니다. */
export function hangulCount(text) {
  return typeof text === 'string' ? (text.match(/[가-힣]/gu) ?? []).length : 0;
}

/*
 * Skill과 agent를 찾을 Claude Code 설정 directory를 프로젝트의 `.claude/`, 사용자 설정 directory 순서로 돌려줍니다.
 * 사용자 설정 directory는 `CLAUDE_CONFIG_DIR` 환경 변수에 적힌 경로이고 환경 변수가 없으면 home directory의 `.claude/`입니다. Claude Code도 이 두 곳에서 skill과 agent를 읽습니다.
 * 이 도구를 프로젝트 밖에 설치하고 skill과 agent를 사용자 설정 directory에만 두어도 hook이 skill과 작성 agent를 요구하도록 사용자 설정 directory까지 돌려줍니다.
 */
export function installRoots(projectRoot) {
  const configured = process.env.CLAUDE_CONFIG_DIR;
  const user = typeof configured === 'string' && configured.length > 0 ? configured : join(homedir(), '.claude');
  return [join(projectRoot, '.claude'), user];
}

/* 프로젝트나 사용자 설정 directory에 이 skill이 설치되어 있는지 봅니다. */
export function skillInstalled(projectRoot, name) {
  return typeof name === 'string' && name.length > 0 &&
    installRoots(projectRoot).some((root) => existsSync(join(root, 'skills', name, 'SKILL.md')));
}

/*
 * 사용자가 직접 보낸 메시지인지 봅니다. 도구 결과와 skill 본문은 Claude Code가 사용자 메시지로 넣은 줄이라 제외합니다.
 * Background agent가 끝났다는 알림도 `origin.kind`가 `task-notification`인 사용자 메시지로 기록되므로 제외합니다. 그래야 알림을 받은 뒤에 쓰는 글도 agent를 호출한 요청 안에서 쓴 글로 봅니다. 이 기록 형식은 Claude Code 2.1.310에서 확인했습니다.
 */
function isUserPrompt(entry) {
  if (entry?.type !== 'user' || entry.isMeta === true) return false;
  if (entry.origin?.kind === 'task-notification') return false;
  /* 대화를 압축한 요약도 사용자 메시지로 기록되지만 Claude가 쓴 글이므로 제외합니다. 제외하지 않으면 압축한 뒤에는 요약이 이번 요청의 시작이 됩니다. 이 기록 형식은 Claude Code 2.1.334에서 확인했습니다. */
  if (entry.isCompactSummary === true) return false;
  const content = entry.message?.content;
  return !(Array.isArray(content) && content.length > 0 && content.every((part) => part?.type === 'tool_result'));
}

/* Transcript를 끝에서부터 읽다가 `stop`이 참을 돌려주는 항목을 만나면 멈추고, 그 항목 뒤의 항목을 순서대로 돌려줍니다. 파일을 읽지 못하면 null을 돌려줍니다. */
function entriesAfter(transcriptPath, stop) {
  let raw;
  try {
    raw = readFileSync(transcriptPath, 'utf-8');
  } catch {
    return null;
  }
  const lines = raw.split('\n');
  const entries = [];
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim();
    if (line.length === 0) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (stop(entry)) break;
    entries.push(entry);
  }
  return entries.reverse();
}

/* Transcript에서 이번 요청의 항목을 순서대로 돌려줍니다. 파일을 읽지 못하면 null을 돌려줍니다. */
export function currentTurn(transcriptPath) {
  return entriesAfter(transcriptPath, isUserPrompt);
}

/* 최근에 사용자가 보낸 메시지의 글을 오래된 순서로 `count`개까지 돌려줍니다. */
export function recentUserPrompts(transcriptPath, count) {
  const prompts = [];
  entriesAfter(transcriptPath, (entry) => {
    if (!isUserPrompt(entry)) return false;
    const content = entry.message?.content;
    const parts = Array.isArray(content) ? content.filter((part) => part?.type === 'text').map((part) => part.text) : [content ?? ''];
    prompts.unshift(parts.join('\n'));
    return prompts.length >= count;
  });
  return prompts;
}

/* 이번 요청을 시작한 사용자 메시지의 글입니다. 찾지 못하면 빈 문자열을 돌려줍니다. */
export const lastUserPrompt = (transcriptPath) => recentUserPrompts(transcriptPath, 1)[0] ?? '';

/* Subagent가 도구를 호출해도 hook은 main session의 transcript 경로를 받습니다. 따라서 이 함수가 subagent의 transcript 경로를 따로 계산합니다. */
export function agentTranscriptPath(transcriptPath, agentId) {
  if (typeof transcriptPath !== 'string' || !transcriptPath.endsWith('.jsonl')) return null;
  if (typeof agentId !== 'string' || !/^[\w-]+$/.test(agentId)) return null;
  return join(transcriptPath.slice(0, -'.jsonl'.length), 'subagents', `agent-${agentId}.jsonl`);
}

/* 주어진 항목에 이 이름의 skill을 호출한 기록이 있는지 봅니다. */
export function usedSkill(entries, name) {
  for (const entry of entries) {
    if (entry?.type !== 'assistant') continue;
    const content = entry.message?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (part?.type !== 'tool_use' || part.name !== 'Skill') continue;
      const called = String(part.input?.skill ?? part.input?.command ?? '').trim().replace(/^\//, '');
      if (called === name) return true;
    }
  }
  return false;
}

/* 대화를 압축한 지점을 표시하는 기록인지 봅니다. */
function isCompactBoundary(entry) {
  return entry?.type === 'system' && entry.subtype === 'compact_boundary';
}

/*
 * 이 session에서 skill을 호출했는지 봅니다. 대화를 마지막으로 압축한 지점 뒤에서 Skill 도구 호출을 찾고, 압축한 적이 없으면 session 처음부터 찾습니다.
 * 압축 지점 뒤에 `invoked_skills` 첨부가 있고 그 안에 이 skill이 있어도 호출했다고 봅니다.
 * Claude가 이미 불러온 skill을 다시 호출하면 Claude Code 2.1.310은 본문을 다시 넣지 않습니다. 따라서 요청마다 다시 호출하게 하지 않습니다. 이 transcript 형식은 2.1.310에서 확인했습니다.
 */
export function loadedSkill(transcriptPath, name) {
  const entries = entriesAfter(transcriptPath, isCompactBoundary);
  if (entries === null) return false;
  return usedSkill(entries, name) || entries.some((entry) =>
    entry?.type === 'attachment' && entry.attachment?.type === 'invoked_skills' &&
    Array.isArray(entry.attachment.skills) && entry.attachment.skills.some((skill) => skill?.name === name));
}

/* 이번 요청에서 skill을 호출하지 않아 차단된 횟수입니다. */
export function skillDenials(entries) {
  let count = 0;
  for (const entry of entries) {
    if (entry?.type !== 'user') continue;
    const content = entry.message?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (part?.type !== 'tool_result') continue;
      const text = typeof part.content === 'string' ? part.content : JSON.stringify(part.content ?? '');
      if (text.includes(SKILL_MISSING)) count += 1;
    }
  }
  return count;
}

/*
 * 한국어를 쓰기 전에 skill을 호출해야 하는지 판단합니다.
 * Skill이 꺼져 있거나 설치되지 않았거나, 한글이 기준보다 적거나, transcript를 읽지 못하면 요구하지 않습니다.
 * Claude가 이 session에서 이미 skill을 호출했거나, 이번 요청에서 작성 agent에게 글을 맡겼거나, hook이 이번 요청에서 정해 둔 횟수만큼 차단했을 때도 요구하지 않습니다.
 */
export function needsSkill({ text, rules, projectRoot, transcriptPath, agentId }) {
  const name = rules.writingSkill;
  if (!skillInstalled(projectRoot, name)) return false;
  if (hangulCount(text) < Math.max(1, rules.writingSkillMinHangul)) return false;
  const path = agentId ? agentTranscriptPath(transcriptPath, agentId) : transcriptPath;
  const entries = path === null ? null : currentTurn(path);
  if (entries === null) return false;
  /* 작성 agent의 frontmatter에 이 skill을 미리 불러오도록 적어 두었으므로 그 agent에게 글을 맡긴 요청에서는 skill을 따로 요구하지 않습니다. */
  if (usedSkill(entries, name) || loadedSkill(path, name) || usedAgent(entries, rules.writerAgent)) return false;
  return skillDenials(entries) < MAX_SKILL_DENIALS;
}

/* Skill을 호출하라고 요구하는 문구입니다. */
export function skillRequest(name, retry) {
  return `이 session에서 아직 ${name} ${SKILL_MISSING}. 한국어를 쓰기 전에 Skill 도구로 ${name} skill을 호출하고 그 절차를 따라 ${retry}`;
}

/* 작성 agent에게 글을 맡기지 않아 hook이 차단할 때 넣는 문구입니다. 같은 요청에서 차단한 횟수를 집계할 때도 씁니다. */
export const WRITER_MISSING = 'agent에게 글을 맡기지 않았습니다';

/* Hook이 같은 요청에서 이만큼 차단했는데도 Claude가 작성 agent에게 글을 맡기지 않으면 hook은 Agent 도구를 사용할 수 없는 환경으로 보고 더는 차단하지 않습니다. */
export const MAX_WRITER_DENIALS = 2;

/* 프로젝트나 사용자 설정 directory에 이 agent가 설치되어 있는지 봅니다. */
export function agentInstalled(projectRoot, name) {
  return typeof name === 'string' && name.length > 0 &&
    installRoots(projectRoot).some((root) => existsSync(join(root, 'agents', `${name}.md`)));
}

/*
 * 이번 요청에서 이 이름의 agent에게 일을 맡겼는지 봅니다. Claude Code 문서에 따르면 2.1.63에서 Task 도구의 이름이 Agent로 바뀌었으므로 두 이름을 모두 봅니다.
 * Agent를 찾지 못한 경우처럼 결과가 오류로 끝난 호출은 맡긴 것으로 보지 않습니다. 결과가 아직 기록되지 않은 호출은 맡긴 것으로 봅니다.
 */
export function usedAgent(entries, name) {
  if (typeof name !== 'string' || name.length === 0) return false;
  const calls = [];
  const failed = new Set();
  for (const entry of entries) {
    const content = entry?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (entry.type === 'assistant' && part?.type === 'tool_use' && (part.name === 'Agent' || part.name === 'Task') &&
        String(part.input?.subagent_type ?? '').trim() === name) calls.push(part.id);
      if (entry.type === 'user' && part?.type === 'tool_result' && part.is_error === true) failed.add(part.tool_use_id);
    }
  }
  return calls.some((id) => id === undefined || !failed.has(id));
}

/* 이번 요청에서 작성 agent에게 글을 맡기지 않아 차단된 횟수입니다. */
export function writerDenials(entries) {
  let count = 0;
  for (const entry of entries) {
    if (entry?.type !== 'user') continue;
    const content = entry.message?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (part?.type !== 'tool_result') continue;
      const text = typeof part.content === 'string' ? part.content : JSON.stringify(part.content ?? '');
      if (text.includes(WRITER_MISSING)) count += 1;
    }
  }
  return count;
}

/*
 * 한글이 많은 글을 작성 agent에게 맡겨야 하는지 판단합니다.
 * 기준 길이는 `minHangul`로 받고 주지 않으면 `writer-agent-min-hangul` 값을 씁니다. 기준이 0이면 요구하지 않습니다.
 * Agent가 꺼져 있거나 설치되지 않았거나, 한글이 기준보다 적거나, transcript를 읽지 못하면 요구하지 않습니다.
 * Subagent가 쓰는 글에도 요구하지 않습니다.
 * Claude가 이번 요청에 이미 그 agent에게 글을 맡겼거나 hook이 같은 요청에서 정해 둔 횟수만큼 차단했을 때도 요구하지 않습니다.
 */
export function needsWriter({ text, rules, projectRoot, transcriptPath, agentId, minHangul = rules.writerAgentMinHangul }) {
  const name = rules.writerAgent;
  if (agentId) return false;
  if (!(minHangul > 0)) return false;
  if (!agentInstalled(projectRoot, name)) return false;
  if (hangulCount(text) < minHangul) return false;
  const entries = typeof transcriptPath === 'string' && transcriptPath.length > 0 ? currentTurn(transcriptPath) : null;
  if (entries === null) return false;
  if (usedAgent(entries, name)) return false;
  return writerDenials(entries) < MAX_WRITER_DENIALS;
}

/* 작성 agent에게 글을 맡기라고 요구하는 문구입니다. */
export function writerRequest(name, minHangul, retry) {
  return (
    `한글이 ${minHangul}자 이상인 글인데 이번 요청에서 아직 ${name} ${WRITER_MISSING}. ` +
    `Agent 도구로 ${name}에게 독자, 글 종류와 분야, 말투, 상대가 확인하려는 질문과 답, 꼭 담을 내용, 참고할 사실을 적은 메모를 넘기고 돌려받은 글로 ${retry} 꼭 담을 내용에는 상대가 알아야 할 것만 적으십시오.`
  );
}
