#!/usr/bin/env node
/* Claude Code mod가 답변을 표시하기 전에 실행하는 script입니다. 표준 입력으로 JSON을 받아 결과를 JSON으로 출력합니다. `action`이 `gate`이면 `answer-gate` 값을 알려 줍니다. `prepare`이면 낱말을 바꾸고 Claude에게 보낼 수정 prompt를 만듭니다. `accept`이면 Claude가 수정한 답변을 확인합니다. */
import { appendFileSync, readFileSync } from 'node:fs';
import { acceptAnswer, prepareAnswer } from './lib/answer.mjs';
import { isEntryPoint, projectRoot, rulesDocPath } from './lib/paths.mjs';
import { loadRules } from './lib/rules.mjs';

/* 규칙 문서를 읽지 못하면 글을 바꾸지 않습니다. */
export function answerFor(input, rules) {
  const off = rules.source === null || rules.answerGate === 'off';
  if (input.action === 'gate') return { gate: off ? 'off' : rules.answerGate };
  if (input.action === 'accept') return off ? { text: input.draft, accepted: false } : acceptAnswer(input, rules);
  return off ? { text: input.text, prompt: null } : prepareAnswer(input, rules);
}

if (isEntryPoint(import.meta.url)) {
  const input = JSON.parse(readFileSync(0, 'utf-8'));
  const output = answerFor(input, loadRules(rulesDocPath(projectRoot())));
  /* 평가 script가 초안과 수정한 결과를 확인할 때만 기록을 남깁니다. */
  if (process.env.KOREAN_STYLE_ANSWER_LOG && input.action !== 'gate') appendFileSync(process.env.KOREAN_STYLE_ANSWER_LOG, `${JSON.stringify({ ...input, output })}\n`);
  process.stdout.write(JSON.stringify(output));
}
