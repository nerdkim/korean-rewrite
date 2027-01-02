/* 저장된 답변을 판정 model에게 읽히는 평가의 회귀 test입니다. 유료 API 대신 가짜 `claude` 명령을 실행합니다. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { formatJudgement, pairResult, readingDistance, summarizeJudgement } from '../scripts/eval-judge.mjs';
import { loadRules } from '../scripts/lib/rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES = loadRules(join(ROOT, 'docs/rules.md'));

const temporary = [];
after(() => temporary.forEach((path) => rmSync(path, { recursive: true, force: true })));

function scratch() {
  const path = mkdtempSync(join(tmpdir(), 'korean-judge-'));
  temporary.push(path);
  return path;
}

test('답의 근거 문장이 끝나는 위치까지 읽은 글자 수를 계산하고 글에 없는 문장이면 계산하지 않는다', () => {
  const text = '보험에 가입해야 합니다.\n\n**기한은 5일입니다.** 견적은 확인 중입니다.';
  assert.equal(readingDistance(text, ['보험에 가입해야 합니다.']), 13);
  assert.equal(readingDistance(text, ['기한은 5일입니다.', '보험에 가입해야 합니다.']), 24);
  assert.equal(readingDistance(text, ['**기한은 5일입니다.**']), 24);
  assert.equal(readingDistance(text, ['기한은 6일입니다.']), null);
  assert.equal(readingDistance(text, []), null);
});

test('글의 순서를 바꿔 두 번 비교해 두 번 모두 같은 글을 골랐을 때만 그 글을 고른 것으로 집계한다', () => {
  assert.equal(pairResult(2, 1), 'installed');
  assert.equal(pairResult(1, 2), 'other');
  assert.equal(pairResult(1, 1), 'tie', '두 번 모두 앞에 놓인 글을 골랐습니다');
  assert.equal(pairResult(0, 1), 'tie');
});

const answer = (text, extra = {}) => ({ id: 'insurance', text, missing: [], forbidden: [], overLength: false, wrongSentenceCount: false, metaComment: false, ...extra });
const GOOD = '손해배상금을 보장하는 보험에 가입해야 합니다. 가입 기한은 5일입니다.';
const BAD = '원인: 사고가 일어날 수 있습니다. 배상할 돈이 필요합니다. 그래서 보험에 가입해야 합니다.';

test('조건을 모두 지킨 답변, 검사기가 일상어나 이름표 문단을 찾은 답변, 맞힌 질문, 읽은 글자 수, 고른 글을 프로필마다 집계한다', () => {
  const rows = [
    { profile: 'baseline', run: 1, answers: [answer(BAD, { forbidden: ['배상할 돈'] })] },
    { profile: 'installed', run: 1, answers: [answer(GOOD)] },
  ];
  const judgement = {
    readings: [
      { profile: 'baseline', run: 1, id: 'insurance', questions: [{ result: 'correct', distance: 60 }, { result: 'wrong', distance: null }] },
      { profile: 'installed', run: 1, id: 'insurance', questions: [{ result: 'correct', distance: 25 }, { result: 'correct', distance: 40 }] },
    ],
    pairs: [
      { profile: 'baseline', run: 1, id: 'insurance', view: 'recipient', first: { better: 2 }, second: { better: 1 } },
      { profile: 'baseline', run: 1, id: 'insurance', view: 'requester', first: { better: 1 }, second: { better: 1 } },
    ],
  };
  const { baseline, installed } = summarizeJudgement(rows, judgement, RULES);
  assert.deepEqual([baseline.satisfied, baseline.everyday, baseline.crowded, baseline.correct], [0, 1, 1, 1]);
  assert.deepEqual(baseline.pairs, { recipient: { total: 1, chosen: 1, tied: 0 }, requester: { total: 1, chosen: 0, tied: 1 } });
  assert.deepEqual([installed.satisfied, installed.everyday, installed.crowded, installed.correct, installed.pairs.recipient.total], [1, 0, 0, 2, 0]);
  const table = formatJudgement(rows, judgement, RULES);
  assert.match(table, /\| 평가 입력의 조건을 모두 지킨 답변 \| 1개 중 0개 \| 1개 중 1개 \|/);
  assert.match(table, /\| 답을 찾으려면 읽어야 하는 글자 수의 중앙값 \| 60자 \| 33자 \|/);
  assert.match(table, /받는 사람의 입장에서 이 도구를 설치한 프로젝트의 글을 선택한 비교 \| 1쌍 중 1쌍 \| - \|/);
  assert.match(table, /글을 부탁한 사람의 입장에서 두 글을 비슷하다고 보거나 순서에 따라 다른 글을 선택한 비교 \| 1쌍 중 1쌍 \| - \|/);
});

/* 요청 종류에 맞는 답을 돌려주는 가짜 `claude`입니다. 글을 비교할 때는 `손해배상금`이 든 글을 고릅니다. */
const FAKE = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('0.0.0 (fake)'); process.exit(0); }
let input = '';
process.stdin.on('data', (part) => { input += part; }).on('end', () => {
  const system = args[args.indexOf('--system-prompt') + 1];
  let value;
  if (system.includes('"answers"')) value = { answers: [{ answer: '가입해야 한다', quotes: [input.match(/[^.>\\n]*가입해야 합니다\\./)[0].trim()] }] };
  else if (system.includes('"results"')) value = { results: ['correct'] };
  else value = { better: input.indexOf('손해배상금') < input.indexOf('배상할 돈') ? 1 : 2, reason: '용어가 맞습니다' };
  console.log(JSON.stringify({ result: '답: ' + JSON.stringify(value), total_cost_usd: 0.01 }));
});
`;

test('`--judge`는 판정 model의 결과를 답변과 같은 directory에 저장하고 `--summary`는 답변 집계표와 판정 model의 집계표를 함께 출력한다', () => {
  const bin = scratch();
  writeFileSync(join(bin, 'claude'), FAKE);
  chmodSync(join(bin, 'claude'), 0o755);
  const out = scratch();
  const row = (profile, text) => ({ profile, model: 'fake', run: 1, costUsd: 0, seconds: 1, answers: [answer(text)] });
  writeFileSync(join(out, 'results.json'), JSON.stringify({ results: [row('baseline', BAD), row('installed', GOOD)] }));
  writeFileSync(join(out, 'cases.json'), JSON.stringify([{ id: 'insurance', prompt: '보험을 검토해 줘', reader: '보험 가입을 결정할 팀장', questions: [{ ask: '가입해야 합니까?', answer: '가입해야 한다' }] }]));
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
  const run = (...args) => spawnSync('node', [join(ROOT, 'scripts/eval-korean.mjs'), ...args], { encoding: 'utf8', env });
  const first = run('--judge', out);
  assert.equal(first.status, 0, first.stderr);
  const saved = JSON.parse(readFileSync(join(out, 'judge.json'), 'utf8'));
  assert.equal(saved.readings.length, 2);
  assert.deepEqual(saved.pairs.map((pair) => pair.view), ['recipient', 'requester']);
  assert.equal(pairResult(saved.pairs[0].first.better, saved.pairs[0].second.better), 'installed');
  assert.match(first.stdout, /사람이 읽고 판단한 결과가 아닙니다/);
  assert.match(run('--summary', out).stdout, /답변 길이 합계[\s\S]*판정 model이 글만 읽고 맞힌 질문 \| 1개 중 1개 \| 1개 중 1개 \|/);
  assert.match(run('--judge', out).stderr, /판정 결과가 이미 있습니다/);
});
