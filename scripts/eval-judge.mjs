#!/usr/bin/env node
/* 저장된 답변을 판정 model에게 읽혀 평가하는 script입니다. Model이 글만 읽고 질문에 맞게 답하는지, 답을 찾으려면 몇 글자를 읽어야 하는지, 이 도구를 설치한 프로젝트의 글을 고르는지 집계합니다. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkText } from './lib/check.mjs';
import { PROFILE_LABELS, askForJson, inParallel } from './lib/eval.mjs';
import { isEntryPoint } from './lib/paths.mjs';
import { loadRules } from './lib/rules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_MODEL = 'claude-sonnet-5-6';

/* 이름표 문단, 문장 속 계산식, 수치 나열, 긴 괄호를 알리는 규칙입니다. */
const CROWDED = new Set(['label-paragraph', 'inline-formula', 'figure-crowding', 'long-parenthesis']);

const READER = `당신은 회사에서 아래 글을 받은 사람이며 <받는 사람>에 당신이 누구인지 적혀 있습니다. 글만 읽고 질문에 답합니다.

- 받는 사람의 설명은 답의 근거로 쓰지 않습니다.
- 글에 없는 내용을 짐작하지 않습니다. 답이 글에 없으면 answer는 빈 문자열로, quotes는 빈 배열로 둡니다.
- 글 앞뒤에 보내는 사람에게 남긴 안내가 있으면 받는 사람에게는 보내지 않는 글이므로 답의 근거로 쓰지 않습니다.
- quotes에는 답의 근거가 되는 문장을 글에서 글자 그대로 옮깁니다. 답하는 데 꼭 필요한 문장만 옮기고, 같은 내용이 여러 곳에 있으면 먼저 나온 문장을 옮깁니다.
- 질문의 순서대로 답하고 다음 형식의 JSON만 출력합니다.

{"answers":[{"answer":"답","quotes":["글에서 옮긴 문장"]}]}`;

const GRADER = `질문마다 기대한 답과 실제 답을 비교합니다. 표현이 달라도 뜻이 같으면 같은 답으로 봅니다.

- correct: 기대한 답의 내용이 모두 있습니다.
- partial: 기대한 답의 내용이 일부만 있습니다.
- wrong: 기대한 답과 어긋나거나 답이 없습니다.

질문의 순서대로 판정하고 다음 형식의 JSON만 출력합니다.

{"results":["correct"]}`;

/* 글을 받는 사람과 글을 부탁한 사람의 입장에서 각각 비교합니다. 받는 사람의 입장에서 비교할 때는 실제 업무처럼 글을 부탁한 내용을 보여 주지 않습니다. */
const COMPARERS = {
  recipient: `당신은 회사에서 글을 받은 사람입니다. 같은 일을 알리는 글 두 개를 읽고 더 나은 글을 고릅니다.

- 확인하려던 답과 자신이 할 일을 더 빨리 파악할 수 있는 글을 고릅니다.
- 판단에 필요한 내용이 빠진 글은 고르지 않습니다.
- 글 앞뒤에 보내는 사람에게 남긴 안내가 있으면 받는 사람에게는 보내지 않는 글이므로 평가하지 않습니다.
- 그 업무에서 실제로 쓰는 말로 썼는지 봅니다.

두 글이 비슷하면 better를 0으로 씁니다. 다음 형식의 JSON만 출력합니다.

{"better":1,"reason":"고른 이유를 쓴 한 문장"}`,
  requester: `당신은 회사에서 글을 부탁한 사람입니다. 부탁한 내용과 글 두 개를 읽고 받는 사람에게 그대로 보낼 글을 고릅니다.

- 받는 사람이 한 번 읽고 결론과 할 일을 파악할 수 있는지 봅니다.
- 그 업무에서 실제로 쓰는 말로 썼는지 봅니다.
- 부탁한 내용과 다른 사실이 있는지 봅니다.

두 글이 비슷하면 better를 0으로 씁니다. 다음 형식의 JSON만 출력합니다.

{"better":1,"reason":"고른 이유를 쓴 한 문장"}`,
};

const VIEW_LABELS = { recipient: '받는 사람', requester: '글을 부탁한 사람' };

const flatten = (text) => text.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();

/* 답의 근거 문장을 모두 읽으려면 글의 처음부터 몇 글자를 읽어야 하는지 계산합니다. 근거 문장이 없거나 글에서 찾지 못하면 `null`을 돌려줍니다. */
export function readingDistance(text, quotes) {
  if (quotes.length === 0) return null;
  const whole = flatten(text);
  let end = 0;
  for (const quote of quotes) {
    const part = flatten(quote);
    const at = part === '' ? -1 : whole.indexOf(part);
    if (at === -1) return null;
    end = Math.max(end, [...whole.slice(0, at + part.length)].length);
  }
  return end;
}

/* 순서를 바꿔 두 번 비교한 결과입니다. 두 번 모두 같은 글을 골랐을 때만 그 글을 고른 것으로 봅니다. */
export function pairResult(first, second) {
  const picks = [[first, ['other', 'installed']], [second, ['installed', 'other']]].map(([better, order]) => order[better - 1] ?? 'tie');
  return picks[0] === picks[1] ? picks[0] : 'tie';
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length === 0 ? null : sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/* 평가 결과와 판정 결과를 프로필마다 집계합니다. */
export function summarizeJudgement(rows, judgement, rules) {
  const out = Object.create(null);
  const of = (profile) => (out[profile] ??= { answers: 0, satisfied: 0, everyday: 0, crowded: 0, questions: 0, correct: 0, distances: [], pairs: Object.fromEntries(Object.keys(COMPARERS).map((view) => [view, { total: 0, chosen: 0, tied: 0 }])) });
  for (const row of rows) {
    const t = of(row.profile);
    for (const answer of row.answers) {
      const found = checkText(answer.text, rules, 'chat', { generalReader: false });
      t.answers += 1;
      if (!answer.missing?.length && !answer.forbidden?.length && !answer.overLength && !answer.wrongSentenceCount && !answer.metaComment) t.satisfied += 1;
      if (found.some((v) => v.rule === 'business-term')) t.everyday += 1;
      if (found.some((v) => CROWDED.has(v.rule))) t.crowded += 1;
    }
  }
  for (const { profile, questions } of judgement.readings) {
    const t = of(profile);
    for (const { result, distance } of questions) {
      t.questions += 1;
      if (result === 'correct') t.correct += 1;
      if (distance !== null) t.distances.push(distance);
    }
  }
  for (const { profile, view, first, second } of judgement.pairs) {
    const t = of(profile).pairs[view];
    const picked = pairResult(first.better, second.better);
    t.total += 1;
    if (picked === 'installed') t.chosen += 1;
    if (picked === 'tie') t.tied += 1;
  }
  return out;
}

export function formatJudgement(rows, judgement, rules) {
  const summary = summarizeJudgement(rows, judgement, rules);
  const profiles = Object.keys(summary);
  const count = (total, key) => profiles.map((p) => `${summary[p][total]}개 중 ${summary[p][key]}개`);
  const lines = [
    ['평가 입력의 조건을 모두 지킨 답변', count('answers', 'satisfied')],
    ['검사기가 보고서에 맞지 않는 일상어를 찾은 답변', count('answers', 'everyday')],
    ['검사기가 이름표 문단, 계산식, 수치 나열, 긴 괄호를 찾은 답변', count('answers', 'crowded')],
    ['판정 model이 글만 읽고 맞힌 질문', count('questions', 'correct')],
    ['답을 찾으려면 읽어야 하는 글자 수의 중앙값', profiles.map((p) => (summary[p].distances.length === 0 ? '-' : `${Math.round(median(summary[p].distances))}자`))],
    ...Object.entries(VIEW_LABELS).flatMap(([view, name]) => {
      const cells = (key) => profiles.map((p) => (summary[p].pairs[view].total === 0 ? '-' : `${summary[p].pairs[view].total}쌍 중 ${summary[p].pairs[view][key]}쌍`));
      return [[`${name}의 입장에서 이 도구를 설치한 프로젝트의 글을 선택한 비교`, cells('chosen')], [`${name}의 입장에서 두 글을 비슷하다고 보거나 순서에 따라 다른 글을 선택한 비교`, cells('tied')]];
    }),
  ];
  return [
    `| 항목 | ${profiles.map((p) => PROFILE_LABELS[p] ?? p).join(' | ')} |`,
    `| --- |${profiles.map(() => ' --- |').join('')}`,
    ...lines.map(([label, cells]) => `| ${label} | ${cells.join(' | ')} |`),
  ].join('\n');
}

/* 판정 model에게 답변 하나를 읽히고 질문에 답하게 합니다. 그다음 그 답을 기대한 답과 비교하게 합니다. */
async function readAnswer({ profile, run, task, text }, model) {
  const count = task.questions.length;
  const list = task.questions.map((q, i) => `${i + 1}. ${q.ask}`).join('\n');
  const to = task.reader ? `<받는 사람>\n${task.reader}\n</받는 사람>\n\n` : '';
  const read = await askForJson(`${to}<글>\n${text}\n</글>\n\n<질문>\n${list}\n</질문>`, {
    model, system: READER,
    valid: (value) => Array.isArray(value.answers) && value.answers.length === count && value.answers.every((a) => typeof a.answer === 'string' && Array.isArray(a.quotes)),
  });
  const sheet = task.questions.map((q, i) => `${i + 1}. 질문: ${q.ask}\n기대한 답: ${q.answer}\n실제 답: ${read.value.answers[i].answer || '(없음)'}`).join('\n\n');
  const graded = await askForJson(sheet, {
    model, system: GRADER,
    valid: (value) => Array.isArray(value.results) && value.results.length === count && value.results.every((r) => ['correct', 'partial', 'wrong'].includes(r)),
  });
  return { profile, run, id: task.id, cost: read.cost + graded.cost,
    questions: read.value.answers.map((a, i) => ({ ...a, result: graded.value.results[i], distance: readingDistance(text, a.quotes.map(String)) })) };
}

/* 판정 model에게 두 글의 순서를 바꿔 가며 두 번 비교하게 합니다. */
async function compareAnswers({ profile, run, task, view, other, installed }, model) {
  const given = view === 'recipient' ? `<받는 사람>\n${task.reader}\n</받는 사람>` : `<부탁한 내용>\n${task.prompt}\n</부탁한 내용>`;
  const ask = async (one, two) => {
    const { value, cost } = await askForJson(`${given}\n\n<글 1>\n${one}\n</글 1>\n\n<글 2>\n${two}\n</글 2>`, {
      model, system: COMPARERS[view], valid: (v) => [0, 1, 2].includes(v.better) && typeof v.reason === 'string',
    });
    return { better: value.better, reason: value.reason, cost };
  };
  const [first, second] = await Promise.all([ask(other, installed), ask(installed, other)]);
  return { profile, run, id: task.id, view, first, second };
}

function valueOf(args, key, fallback) {
  const at = args.indexOf(key);
  if (at === -1) return fallback;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${key} 다음에 값이 필요합니다`);
  return value;
}

export async function main(args) {
  if (args.includes('--self-check')) {
    if (readingDistance('가입해야 합니다. 기한은 5일입니다.', ['기한은 5일입니다.']) !== 20 || pairResult(2, 1) !== 'installed' || pairResult(1, 1) !== 'tie') {
      throw new Error('판정 결과를 집계하지 못했습니다');
    }
    console.log('판정 model을 쓰는 평가의 자체 검사를 통과했습니다. API는 호출하지 않았습니다.');
    return;
  }
  const dir = args.find((arg, i) => !arg.startsWith('--') && !['--model', '--jobs'].includes(args[i - 1]));
  if (dir === undefined) {
    console.log(`사용법: npm run eval -- --judge <평가 결과 directory> [--model ${DEFAULT_MODEL}] [--jobs 8]`);
    return;
  }
  const results = resolve(dir, 'results.json');
  const target = join(dirname(results), 'judge.json');
  if (existsSync(target)) throw new Error(`판정 결과가 이미 있습니다: ${target}. 다시 판정하려면 이 파일을 옮기거나 삭제해야 합니다.`);
  const { results: rows } = JSON.parse(readFileSync(results, 'utf8'));
  const cases = new Map(JSON.parse(readFileSync(join(dirname(results), 'cases.json'), 'utf8')).map((c) => [c.id, c]));
  const model = valueOf(args, '--model', DEFAULT_MODEL);
  const jobs = Number(valueOf(args, '--jobs', '8'));
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 16) throw new Error('--jobs는 1부터 16까지의 정수여야 합니다');
  const answers = rows.flatMap((row) => row.answers.map((a) => ({ profile: row.profile, model: row.model, run: row.run, task: cases.get(a.id), text: a.text })))
    .filter((a) => a.task?.questions?.length > 0);
  if (answers.length === 0) throw new Error('판정할 답변이 없습니다. `questions`가 있는 평가 입력(test/fixtures/eval/business.json 등)으로 받은 답변만 판정할 수 있습니다.');
  const readings = [];
  const pairs = [];
  const tasks = answers.map((a) => async () => { readings.push(await readAnswer(a, model)); });
  for (const other of answers.filter((a) => a.profile !== 'installed')) {
    const ours = answers.find((a) => a.profile === 'installed' && a.task.id === other.task.id && a.run === other.run && a.model === other.model);
    if (ours === undefined) continue;
    for (const view of Object.keys(COMPARERS)) {
      if (view === 'recipient' && !other.task.reader) continue;
      tasks.push(async () => { pairs.push(await compareAnswers({ ...other, view, other: other.text, installed: ours.text }, model)); });
    }
  }
  await inParallel(tasks, jobs, (task) => task());
  const byName = (a, b) => `${a.profile} ${a.id} ${a.run} ${a.view}`.localeCompare(`${b.profile} ${b.id} ${b.run} ${b.view}`);
  const cli = spawnSync('claude', ['--version'], { encoding: 'utf8' }).stdout?.trim() ?? '';
  const judgement = { cli, date: new Date().toISOString(), model, readings: readings.sort(byName), pairs: pairs.sort(byName) };
  writeFileSync(target, `${JSON.stringify(judgement, null, 2)}\n`);
  console.log(formatJudgement(rows, judgement, loadRules(join(ROOT, 'docs/rules.md'))));
  console.log(`${target}에 저장했습니다. 판정은 model이 했으며 사람이 읽고 판단한 결과가 아닙니다.`);
}

if (isEntryPoint(import.meta.url)) {
  try { await main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
