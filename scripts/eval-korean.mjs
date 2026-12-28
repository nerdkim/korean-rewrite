#!/usr/bin/env node
/* 실제 model의 답변을 비교하는 script입니다. 유료 API를 사용하므로 --run을 줄 때만 model을 호출합니다. --with-hooks를 주면 이 도구를 설치한 프로젝트에서 hook과 skill이 실제로 동작합니다. 주지 않으면 모든 프로필의 프로젝트에서 hook과 skill, Claude Code의 내장 도구를 끕니다. */
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isEntryPoint } from './lib/paths.mjs';
import { loadRules, withRegister } from './lib/rules.mjs';
import { blockingViolations, checkText } from './lib/check.mjs';
import { CHAR_CLASSES, SHORTCODE_RE } from './lib/rules/chars.mjs';
import { PROFILE_LABELS, inParallel, runClaude } from './lib/eval.mjs';
import { formatJudgement, main as judgeMain } from './eval-judge.mjs';
import { main as reviewerMain } from './eval-reviewer.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/* IT 용어를 한글 음차로 쓴 곳을 찾는 규칙입니다. 일반 뜻도 있어 경고로만 알리는 음차도 함께 집계합니다. */
const TRANSLITERATION_RULES = new Set(['transliteration', 'ambiguous-transliteration']);

/* Stop hook이 답변을 다시 쓰게 했는지 hook 출력으로 판단합니다. 출력이 JSON이 아니면 다시 쓰게 하지 않은 것으로 봅니다. */
function stopBlocked(responses) {
  return (responses ?? []).some((h) => {
    if (h?.event !== 'Stop') return false;
    try {
      return JSON.parse(h.output).decision === 'block';
    } catch {
      return false;
    }
  });
}

/*
 * 저장된 답변을 프로필마다 집계합니다. 사람이나 생성형 AI가 읽고 판단해야 하는 항목은 빼고 검사기와 기록으로 확인할 수 있는 항목만 집계합니다.
 * Emoji와 가운뎃점은 인라인 코드만 빼고 찾으므로 코드 블록 안에 있어도 집계합니다.
 * Stop hook이 다시 쓰게 한 답변은 다시 쓴 글이 저장되므로 다시 쓰게 한 답변 수도 함께 집계합니다.
 * 검사기는 답변에서 IT 용어의 한글 음차와 번역어를 경고로만 보고하므로 이 경고만 나온 답변은 오류를 찾은 답변 수에 들어가지 않습니다. 따라서 음차나 번역어를 찾은 답변은 별도 항목으로 집계합니다. 사용자가 준 글을 다듬은 답변처럼 한글 표기를 그대로 두어야 하는 답변도 이 항목에 들어갑니다.
 */
export function summarize(rows, rules) {
  /* 프로필 이름이 `__proto__` 같은 값이어도 다른 객체에 속성이 생기지 않게 prototype이 없는 객체에 모읍니다. */
  const out = Object.create(null);
  /* 말투를 합니다체로 정한 규칙에서 해요체 어미가 걸린 답변은 말투를 해요체로 바꾼 규칙으로 다시 검사합니다. 이 검사에서 말투 오류가 없으면 해요체로만 쓴 답변으로 집계합니다. 합니다체와 해요체를 섞은 답변은 이 검사에서 `-니다` 어미가 말투 오류로 걸리므로 해요체로만 쓴 답변으로 집계하지 않습니다. */
  const haeyoRules = withRegister(rules, '해요체');
  for (const row of rows) {
    if (!Array.isArray(row?.answers) || row.answers.some((answer) => typeof answer?.text !== 'string')) {
      throw new Error(`answers 배열이 없거나 답변 글(text)이 빠진 행입니다: ${JSON.stringify(row?.profile ?? null)}`);
    }
    const t = (out[row.profile] ??= { answers: 0, skill: 0, rewritten: 0, errors: 0, register: 0, haeyoOnly: 0, transliteration: 0, looseTranslation: 0, emoji: 0, middot: 0, attribution: 0,
      overLength: 0, forbidden: 0, chars: 0, costUsd: 0, seconds: 0, firstAnswers: 0, firstCostUsd: 0, repeatAnswers: 0, repeatCostUsd: 0 });
    t.costUsd += row.costUsd ?? 0;
    t.seconds += row.seconds ?? 0;
    /* 같은 요청을 다시 보내면 API가 처음 요청 때 cache에 저장해 둔 입력을 다시 읽으므로 비용이 감소합니다. 따라서 다시 보낸 요청의 비용은 따로 집계합니다. `run`이 없는 행은 처음 보낸 요청으로 봅니다. */
    if ((row.run ?? 1) > 1) {
      t.repeatAnswers += row.answers.length;
      t.repeatCostUsd += row.costUsd ?? 0;
    } else {
      t.firstAnswers += row.answers.length;
      t.firstCostUsd += row.costUsd ?? 0;
    }
    const rewritten = stopBlocked(row.hookResponses);
    for (const answer of row.answers) {
      const found = checkText(answer.text, rules, 'chat');
      const prose = answer.text.replace(/`[^`\n]*`/g, ' ');
      t.answers += 1;
      if ((row.skills ?? []).includes(rules.writingSkill)) t.skill += 1;
      if (rewritten) t.rewritten += 1;
      if (blockingViolations(found).length > 0) t.errors += 1;
      if (found.some((v) => v.rule === 'wrong-register')) {
        t.register += 1;
        if (!checkText(answer.text, haeyoRules, 'chat').some((v) => v.rule === 'wrong-register')) t.haeyoOnly += 1;
      }
      if (found.some((v) => TRANSLITERATION_RULES.has(v.rule))) t.transliteration += 1;
      if (found.some((v) => v.rule === 'loose-translation')) t.looseTranslation += 1;
      if (found.some((v) => v.rule === 'ai-attribution')) t.attribution += 1;
      if (CHAR_CLASSES.emoji.re.test(prose) || SHORTCODE_RE.test(prose)) t.emoji += 1;
      if (CHAR_CLASSES.middot.re.test(prose)) t.middot += 1;
      /* 평가 script가 답변을 저장할 때 평가 입력의 `maxChars`와 `mustNot`으로 판단해 둔 값입니다. */
      if (answer.overLength === true) t.overLength += 1;
      if ((answer.forbidden ?? []).length > 0) t.forbidden += 1;
      t.chars += [...answer.text].length;
    }
  }
  for (const t of Object.values(out)) {
    for (const key of ['costUsd', 'firstCostUsd', 'repeatCostUsd']) t[key] = Math.round(t[key] * 1e6) / 1e6;
  }
  return out;
}

/* `summarize`의 결과를 README에 옮길 수 있는 Markdown 표로 만듭니다. */
export function formatSummary(summary) {
  const profiles = Object.keys(summary);
  if (profiles.length === 0) throw new Error('집계할 답변이 없습니다');
  /* 답변이 없는 프로필은 평균을 낼 수 없으므로 `-` 기호를 씁니다. */
  /* 금액은 `$0.095`처럼 통화 기호를 숫자 앞에 붙이고 다른 단위는 숫자 뒤에 붙입니다. */
  const withUnit = (value, unit) => (unit === '$' ? `$${value}` : `${value}${unit}`);
  const ratio = (p, key, answers, digits, unit) => (summary[p][answers] === 0 ? '-' : withUnit((summary[p][key] / summary[p][answers]).toFixed(digits), unit));
  const average = (p, key, digits, unit) => ratio(p, key, 'answers', digits, unit);
  const count = (key) => profiles.map((p) => `${summary[p].answers}개 중 ${summary[p][key]}개`);
  /* `whenAny`로 넣는 항목은 모든 프로필에서 0이면 표에 넣지 않습니다. 그래서 이 항목을 추가하기 전에 README에 옮긴 표도 같은 명령으로 다시 만들 수 있습니다. */
  const whenAny = (key, label) => (profiles.some((p) => summary[p][key] > 0) ? [[label, count(key)]] : []);
  /* 같은 요청을 다시 보낸 결과가 있으면 비용을 두 줄로 나눕니다. 그러면 다시 보낸 요청이 cache를 쓰지 못해 비용이 감소하지 않은 경우를 표에서 바로 알아볼 수 있습니다. */
  const cost = profiles.some((p) => summary[p].repeatAnswers > 0)
    ? [['처음 보낸 요청에서 답변 하나에 든 평균 비용', profiles.map((p) => ratio(p, 'firstCostUsd', 'firstAnswers', 3, '$'))],
      ['같은 요청을 다시 보냈을 때 답변 하나에 든 평균 비용', profiles.map((p) => ratio(p, 'repeatCostUsd', 'repeatAnswers', 3, '$'))]]
    : [['답변 하나에 든 평균 비용', profiles.map((p) => average(p, 'costUsd', 3, '$'))]];
  const lines = [
    ['Skill을 거친 답변', count('skill')],
    ['Stop hook이 다시 쓰게 한 답변', count('rewritten')],
    ['검사기가 오류를 찾은 답변', count('errors')],
    ['검사기가 해요체 어미를 찾은 답변', count('register')],
    ['해요체로만 쓴 답변', count('haeyoOnly')],
    ['검사기가 IT 용어의 한글 음차를 찾은 답변', count('transliteration')],
    ['검사기가 IT 용어의 번역어를 찾은 답변', count('looseTranslation')],
    ['Emoji가 들어간 답변', count('emoji')],
    ['가운뎃점이 들어간 답변', count('middot')],
    ['Claude Code 생성 표시가 들어간 답변', count('attribution')],
    ...whenAny('overLength', '평가 입력이 정한 길이를 넘은 답변'),
    ...whenAny('forbidden', '평가 입력이 금지한 표현이 든 답변'),
    ['답변 길이 합계', profiles.map((p) => `${summary[p].chars.toLocaleString('en-US')}자`)],
    ...cost,
    ['답변 하나를 받는 데 걸린 평균 시간', profiles.map((p) => average(p, 'seconds', 1, '초'))],
  ];
  return [
    `| 항목 | ${profiles.map((p) => (Object.hasOwn(PROFILE_LABELS, p) ? PROFILE_LABELS[p] : p)).join(' | ')} |`,
    `| --- |${profiles.map(() => ' --- |').join('')}`,
    ...lines.map(([label, cells]) => `| ${label} | ${cells.join(' | ')} |`),
  ].join('\n');
}
export function answersOf(text, cases) {
  return cases.map(({ id }) => {
    const matches = [...text.matchAll(new RegExp(`<answer id="${id}">([\\s\\S]*?)</answer>`, 'g'))];
    if (matches.length !== 1) throw new Error(`답변이 없거나 중복되었습니다: ${id}`);
    return { id, text: matches[0][1].trim() };
  });
}

export function assessAnswer(answer, task) {
  const sentences = (answer.text.match(/[.!?](?=\s|$)/g) ?? []).length || (answer.text.trim() ? 1 : 0);
  /* `1,850만 원`과 `1,850만원`, `Staging`과 `staging`은 같은 말로 봅니다. */
  const plain = (value) => value.toLowerCase().replace(/\s+/g, '');
  const has = (term) => plain(answer.text).includes(plain(term));
  return { ...answer, chars: [...answer.text].length, sentences,
    missing: [...task.must.filter(term => !has(term)),
      ...(task.mustAny ?? []).filter(group => !group.some(has)).map(group => group.join(' / '))],
    forbidden: (task.mustNot ?? []).filter(term => answer.text.includes(term)),
    overLength: [...answer.text].length > task.maxChars,
    /* 읽는 사람을 정해 둔 입력에서는 `단가표는 유지하였습니다`가 글의 내용이므로 해설하는 말로 보지 않습니다. */
    metaComment: /\(\s*\d+문장\s*\)|원문이 이미 자연|원문이 자연|(?:고칠|수정할) 부분이 없/.test(answer.text) ||
      (task.reader === undefined && /그대로 두었습니다|유지(?:하였|했)습니다/.test(answer.text)),
    wrongSentenceCount: (task.sentences !== undefined && sentences !== task.sentences) ||
      (task.maxSentences !== undefined && sentences > task.maxSentences), rubric: task.rubric };
}

/* 이 도구를 설치하는 프로필인지 봅니다. */
const installs = (profile) => profile === 'installed' || profile === 'previous';

/* 프로필마다 임시 프로젝트를 만들고 그 경로를 돌려줍니다. */
function prepareProject({ scratch, profile, withHooks, reference, previous, hashes, out }) {
  const cwd = join(scratch, profile);
  mkdirSync(cwd);
  if (profile === 'baseline') return cwd;
  const source = profile === 'previous' ? resolve(previous) : ROOT;
  if (withHooks && installs(profile)) {
    const install = spawnSync('node', [join(source, 'scripts/install.mjs'), '--target', cwd], { encoding: 'utf8' });
    if (install.status !== 0) throw new Error(`설치에 실패했습니다: ${install.stderr}`);
  }
  const stylePath = profile === 'legacy' ? join(resolve(reference), '.claude/output-styles/korean-style.md') : join(source, 'output-styles/korean-style.md');
  const style = readFileSync(stylePath, 'utf8');
  hashes[profile] = createHash('sha256').update(style).digest('hex');
  if (!withHooks || profile === 'legacy') {
    mkdirSync(join(cwd, '.claude/output-styles'), { recursive: true });
    writeFileSync(join(cwd, '.claude/output-styles/korean-style.md'), style);
    writeFileSync(join(cwd, '.claude/settings.json'), JSON.stringify({ outputStyle: 'korean-style' }));
  }
  writeFileSync(join(out, `${profile}-style.md`), style);
  return cwd;
}

const OUR_NAMES = /(?:^|:)korean-/u;

/* Claude Code가 session을 시작할 때 알려 준 output style과 이 도구의 skill, agent, plugin 이름을 돌려줍니다. */
export function environmentOf(events) {
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init') ?? {};
  const names = (list) => (list ?? []).map((item) => (typeof item === 'string' ? item : item?.name)).filter((name) => typeof name === 'string' && OUR_NAMES.test(name));
  return { outputStyle: init.output_style ?? null, skills: names(init.skills), agents: names(init.agents), plugins: names(init.plugins) };
}

/* 이 도구를 설치하지 않은 프로젝트에 이 도구가 적용됐거나 설치한 프로젝트에 적용되지 않았으면 이유를 돌려줍니다. 사용자 설정 directory에 이 도구를 설치한 컴퓨터에서 평가해도 비교 결과가 섞이지 않게 합니다. */
export function contamination({ outputStyle, skills, agents, plugins }, installed) {
  if (installed) return skills.includes('korean-rewrite') && outputStyle === 'korean-style' ? null : '이 도구를 설치한 프로젝트에서 skill이나 output style이 적용되지 않았습니다. 결과 directory의 .jsonl 파일에서 session 설정을 확인해야 합니다.';
  const found = [...skills, ...agents, ...plugins];
  if (found.length > 0) return `이 도구를 설치하지 않은 프로젝트에 이 도구의 skill, agent, plugin이 적용됐습니다: ${found.join(', ')}. 사용자 설정 directory에 이 도구를 설치했으면 제거한 뒤 다시 평가해야 합니다.`;
  return null;
}

/* 평가용 임시 프로젝트에서 실행한 session의 transcript를 삭제합니다. Claude Code는 프로젝트 경로에서 영문자와 숫자가 아닌 문자를 `-`로 대체한 이름의 directory에 transcript를 저장합니다. */
export function removeSessionLogs(scratch, configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')) {
  const projects = join(configDir, 'projects');
  if (!existsSync(projects)) return;
  const name = basename(scratch).replace(/[^a-zA-Z0-9]/g, '-');
  for (const dir of readdirSync(projects)) if (dir.includes(`-${name}-`)) rmSync(join(projects, dir), { recursive: true, force: true });
}

async function main() {
  const args = process.argv.slice(2);
  const value = (key, fallback) => {
    const i = args.indexOf(key);
    if (i < 0) return fallback;
    if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${key} 다음에 값이 필요합니다`);
    return args[i + 1];
  };
  /* `--reviewer`를 주면 답변 대신 검토 model이 고칠 문장을 얼마나 지적하는지 측정합니다. */
  if (args.includes('--reviewer')) {
    reviewerMain(args.filter((arg) => arg !== '--reviewer'));
    return;
  }
  /* `--judge`를 주면 저장된 답변을 판정 model에게 읽히고 맞힌 질문과 고른 글을 집계합니다. */
  if (args.includes('--judge')) {
    await judgeMain(args.filter((arg) => arg !== '--judge'));
    return;
  }
  if (args.includes('--self-check')) {
    if (answersOf('<answer id="a">ok</answer>', [{ id: 'a' }])[0].text !== 'ok') throw new Error('답변을 읽지 못했습니다');
    console.log('eval 자체 검사를 통과했습니다. API는 호출하지 않았습니다.');
    return;
  }
  if (args.includes('--summary')) {
    /* `--summary` 바로 뒤에 이어 쓴 결과 directory나 results.json 경로만 받습니다. API를 호출하지 않습니다. */
    const after = args.slice(args.indexOf('--summary') + 1);
    const end = after.findIndex((arg) => arg.startsWith('--'));
    if (end !== -1) throw new Error('--summary는 다른 option과 함께 쓰지 않습니다');
    const files = [...new Set(after.map((path) => resolve(path.endsWith('.json') ? path : join(path, 'results.json'))))];
    if (files.length === 0) throw new Error('--summary 다음에 평가 결과 경로가 필요합니다');
    const rows = files.flatMap((file) => {
      const results = JSON.parse(readFileSync(file, 'utf8')).results;
      if (!Array.isArray(results)) throw new Error(`평가 결과 파일이 아닙니다: ${file}`);
      return results;
    });
    const rules = loadRules(join(ROOT, 'docs/rules.md'));
    console.log(formatSummary(summarize(rows, rules)));
    /* `--judge`로 측정한 결과가 같은 directory에 있으면 함께 집계합니다. */
    const judged = files.map((file) => join(dirname(file), 'judge.json')).filter((file) => existsSync(file)).map((file) => JSON.parse(readFileSync(file, 'utf8')));
    if (judged.length > 0) {
      console.log(`\n${formatJudgement(rows, { readings: judged.flatMap((j) => j.readings), pairs: judged.flatMap((j) => j.pairs) }, rules)}`);
    }
    return;
  }
  if (!args.includes('--run')) {
    console.log('사용법: npm run eval -- --run [--models claude-sonnet-5-6,claude-opus-5-6] [--profiles baseline,installed] [--reference DIR] [--out DIR] [--previous DIR] [--repeat 1] [--jobs 4] [--individual] [--cases FILE] [--effort low] [--with-hooks] | --judge <결과 directory> | --summary <결과 경로>...');
    return;
  }
  const cases = JSON.parse(readFileSync(resolve(value('--cases', join(ROOT, 'test/fixtures/eval/cases.json'))), 'utf8'));
  if (!Array.isArray(cases) || !cases.length || cases.some(c => !/^[a-z][a-z0-9-]*$/.test(c.id) ||
      typeof c.prompt !== 'string' || !Array.isArray(c.must) || c.must.some(t => typeof t !== 'string') ||
      (c.mustAny !== undefined && (!Array.isArray(c.mustAny) || c.mustAny.some(g => !Array.isArray(g) ||
        !g.length || g.some(t => typeof t !== 'string')))) ||
      (c.mustNot !== undefined && (!Array.isArray(c.mustNot) || c.mustNot.some(t => typeof t !== 'string' || !t))) ||
      !Number.isFinite(c.maxChars)) ||
      new Set(cases.map(c => c.id)).size !== cases.length) throw new Error('평가 입력 파일의 형식이 올바르지 않습니다');
  const individual = args.includes('--individual');
  const withHooks = args.includes('--with-hooks');
  const effort = value('--effort', 'low');
  if (!['low', 'medium', 'high'].includes(effort)) throw new Error('--effort는 low, medium, high 가운데 하나여야 합니다');
  const models = value('--models', 'claude-sonnet-5-6,claude-opus-5-6').split(',');
  const profiles = value('--profiles', 'baseline,installed').split(',');
  const reference = value('--reference', null);
  if (reference && !profiles.includes('legacy')) profiles.splice(1, 0, 'legacy');
  if (profiles.includes('legacy') && !reference) throw new Error('legacy 프로필에는 --reference가 필요합니다');
  /* `--previous`에는 비교할 이전 버전의 repository 경로를 지정합니다. */
  const previous = value('--previous', null);
  if (previous && !profiles.includes('previous')) profiles.splice(1, 0, 'previous');
  if (profiles.includes('previous') && (!previous || !withHooks)) throw new Error('previous 프로필에는 --previous와 --with-hooks가 필요합니다');
  if (profiles.some(p => !['baseline', 'previous', 'installed', 'legacy'].includes(p))) throw new Error('--profiles에는 baseline, previous, installed, legacy만 쓸 수 있습니다');
  const jobs = Number(value('--jobs', '4'));
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 16) throw new Error('--jobs는 1부터 16까지의 정수여야 합니다');
  const repeat = Number(value('--repeat', '1'));
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 10) throw new Error('--repeat는 1부터 10까지의 정수여야 합니다');
  const out = resolve(value('--out', '.eval/latest'));
  if (existsSync(join(out, 'results.json'))) throw new Error('결과가 이미 있습니다. --out으로 새 경로를 지정하십시오.');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'cases.json'), JSON.stringify(cases, null, 2) + '\n');
  const batchPrompt = '각 요청에 독립적으로 답하세요. 결과만 <answer id="ID">답변</answer> 형식으로 출력하세요. 다른 설명은 붙이지 마세요.\n' + cases.map(c => `${c.id}: ${c.prompt}`).join('\n');
  const cli = spawnSync('claude', ['--version'], { encoding: 'utf8' });
  if (cli.status !== 0) throw new Error('claude CLI를 실행할 수 없습니다');
  const hashes = {};
  const rows = [];
  const scratch = mkdtempSync(join(tmpdir(), 'korean-bench-'));
  const save = () => writeFileSync(join(out, 'results.json'), JSON.stringify({ cli: cli.stdout.trim(), date: new Date().toISOString(),
    casesHash: createHash('sha256').update(JSON.stringify(cases)).digest('hex'), hashes, effort, jobs, batch: !individual, hooks: withHooks,
    results: rows.filter(Boolean) }, null, 2) + '\n');
  try {
    const tasks = [];
    for (const profile of profiles) {
      const cwd = prepareProject({ scratch, profile, withHooks, reference, previous, hashes, out });
      for (const model of models) for (let run = 1; run <= repeat; run++) for (const group of individual ? cases.map(c => [c]) : [cases]) {
        tasks.push({ profile, cwd, model, run, group });
      }
    }
    await inParallel(tasks, jobs, async ({ profile, cwd, model, run, group }, index) => {
      const file = `${profile}-${model}-${run}${individual ? '-' + group[0].id : ''}`.replace(/[^\w.-]/g, '_');
      const liveHooks = withHooks && installs(profile);
      const plugin = join(cwd, '.claude/skills/korean-answer');
      const started = Date.now();
      const gateLog = join(scratch, `${file}.gate.jsonl`);
      /* --with-hooks를 주면 모든 프로필의 프로젝트에서 Skill, Read, Bash 도구를 켜고 검사기 명령을 허용합니다. Skill과 검사기는 이 도구를 설치한 프로젝트에만 있습니다. */
      const tools = withHooks
        ? ['--tools', 'Skill,Read,Bash', '--allowedTools', 'Bash(node .korean-style/scripts/check-korean.mjs:*)']
        : ['--tools', '', '--disable-slash-commands'];
      const call = await runClaude(['-p', '--model', model, '--effort', effort, '--output-format', 'stream-json', '--verbose', '--include-hook-events', ...tools,
        '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--setting-sources', 'project',
        /* `-p`로 실행한 Claude Code는 프로젝트에 설치한 mod를 load하지 않으므로 경로를 직접 넘깁니다. */
        ...(liveHooks && existsSync(plugin) ? ['--plugin-dir', plugin] : []),
        /* Hook은 transcript에서 사용자의 요청을 읽습니다. 따라서 hook을 실행할 때는 transcript를 저장하고 평가를 마치면 삭제합니다. */
        '--settings', JSON.stringify({ disableAllHooks: !liveHooks }), ...(liveHooks ? [] : ['--no-session-persistence'])],
      /* `KOREAN_STYLE_REVIEWING`이 1이면 검토 hook이 검토 model을 호출하지 않습니다. 답변에 대한 지적은 다음 요청에 전달되므로 요청 하나만 보내는 평가에는 필요하지 않습니다. */
      { cwd, input: individual ? group[0].prompt : batchPrompt, env: { ...process.env, KOREAN_STYLE_ANSWER_LOG: gateLog, KOREAN_STYLE_REVIEWING: '1' } });
      writeFileSync(join(out, `${file}.jsonl`), call.stdout);
      if (call.status !== 0) throw new Error(`${file}: ${call.stderr || call.stdout}`);
      const events = call.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
      const environment = environmentOf(events);
      const problem = contamination(environment, liveHooks);
      if (problem !== null) throw new Error(`${file}: ${problem}`);
      const response = events.findLast(e => e.type === 'result');
      const skills = events.flatMap(e => e.type === 'assistant' ? (e.message?.content ?? []) : [])
        .filter(part => part.type === 'tool_use' && part.name === 'Skill').map(part => part.input?.skill ?? part.input?.command);
      if (!response) throw new Error(`${file}: 결과가 없습니다`);
      if (response.is_error || typeof response.result !== 'string') throw new Error(`${file}: ${JSON.stringify(response)}`);
      const parsed = individual ? [{ id: group[0].id, text: response.result.trim() }] : answersOf(response.result, cases);
      const answers = parsed.map((a, i) => assessAnswer(a, group[i]));
      if (!Object.keys(response.modelUsage ?? {}).includes(model)) throw new Error(`modelUsage에 요청한 model이 없습니다: ${JSON.stringify(response.modelUsage)}`);
      const usage = response.usage ?? {};
      const gate = existsSync(gateLog) ? readFileSync(gateLog, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
      const row = { profile, model, run, actualModels: Object.keys(response.modelUsage ?? {}),
        seconds: (Date.now() - started) / 1000, apiMs: response.duration_api_ms,
        inputTokens: (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
        outputTokens: usage.output_tokens, costUsd: response.total_cost_usd, turns: response.num_turns,
        hooks: liveHooks, environment, skills, gate,
        hookResponses: events.filter(e => e.subtype === 'hook_response').map(e => ({ event: e.hook_event, output: e.stdout, exitCode: e.exit_code })), answers };
      rows[index] = row;
      save();
      console.log(`${file}: ${row.seconds.toFixed(1)}초, 입력 token ${row.inputTokens}, 출력 token ${row.outputTokens}, 평가 입력의 조건을 모두 지킨 답변 ${answers.filter(a => !a.missing.length && !a.forbidden.length && !a.overLength && !a.wrongSentenceCount && !a.metaComment).length}/${group.length}`);
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    removeSessionLogs(scratch);
  }
  console.log(`${out}/results.json에 저장했습니다. 답변마다 요청과 나란히 놓고 검토하십시오.`);
}

if (isEntryPoint(import.meta.url)) {
  try { await main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
