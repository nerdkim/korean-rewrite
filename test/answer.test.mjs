/* 답변을 화면에 표시하기 전에 확인하는 기능의 회귀 test입니다. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { answerFor } from '../scripts/answer.mjs';
import { acceptAnswer, changedFacts, prepareAnswer } from '../scripts/lib/answer.mjs';
import { loadRules } from '../scripts/lib/rules.mjs';
import { fencedBlocks, unwrapProse } from '../scripts/lib/text.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES_DOC = join(ROOT, 'docs', 'rules.md');
const RULES = loadRules(RULES_DOC);
const prepare = (text, options = {}, rules = RULES) => prepareAnswer({ text, ...options }, rules);
const accept = (draft, answer, options = {}) => acceptAnswer({ draft, reply: `<answer>\n${answer}\n</answer>`, ...options }, RULES);

const temporary = [];
after(() => temporary.forEach((path) => rmSync(path, { recursive: true, force: true })));
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'korean-style-answer-'));
  temporary.push(dir);
  return dir;
}

const LONG = '사무실의 회의실 예약 방식을 온라인으로 전환하였습니다. 전화로 예약하면 담당자가 자리를 비웠을 때 예약이 누락되었습니다. 직원은 사내 홈페이지에서 회의실과 시간을 선택합니다. '.repeat(4).trim();

test('검사기가 문제를 찾지 못한 답변은 길어도 Claude에게 수정하게 하지 않는다', () => {
  for (const text of ['네, 가능합니다. 관리자 화면에서 권한을 변경하면 바로 적용됩니다.', LONG]) assert.deepEqual(prepare(text), { text, prompt: null });
});

test('상황에 맞지 않는 단어, 이름표 문단, 계산식, 오류가 있는 답변은 Claude에게 수정하게 한다', () => {
  for (const [text, found] of [
    ['이 보험은 사고 피해자에게 배상할 돈을 보장합니다.', /손해배상금/],
    ['원인: 창고 문이 열려 있었습니다. 온도가 올라가 식품이 상하였습니다.', /이름표 "원인"/],
    ['창고 임대료는 12평 x 30일 x $4 = $1,440입니다.', /계산식/],
    ['회의실 예약을 변경했어요.', /말투/],
  ]) {
    const { prompt } = prepare(text);
    assert.match(prompt, found, text);
    assert.ok(prompt.includes(text), '초안을 prompt에 넣습니다');
    assert.match(prompt, /초안에 없는 사실, 수치, 의견을 추가하지 마십시오/);
    assert.doesNotMatch(prompt, /\{draft\}|\{problems\}/);
  }
});

test('정한 길이보다 긴 글, 진행 보고, 사용자가 붙여 넣은 글을 다듬은 답변은 Claude에게 수정하게 하지 않고, 진행 보고에서는 낱말만 치환한다', () => {
  const text = `${LONG} 이 보험은 사고 피해자에게 배상할 돈을 보장합니다.`;
  assert.ok(prepare(text, { request: '보험의 보장 범위를 설명해줘.' }).prompt !== null);
  assert.equal(prepare(`${text}\n`.repeat(8)).prompt, null);
  assert.deepEqual(prepare(`${text} 스크린숏을 첨부했습니다.`, { final: false }), { text: `${text} 스크린샷을 첨부하였습니다.`, prompt: null });
  assert.equal(prepare(text, { request: `다음 글을 다듬어줘.\n${'지난달에는 신청 인원이 많지 않아 교육을 한 번만 진행하였습니다. '.repeat(8)}` }).prompt, null);
});

test('음차를 영어로 치환할지 판단할 때 같은 답변의 앞부분도 본다', () => {
  const text = '모델은 내일 교체합니다.';
  assert.equal(prepare(text).text, text, '일상에서 쓰는 외래어만 있으면 그대로 둡니다');
  assert.equal(prepare(text, { before: 'API server를 재시작했습니다.\n\n' }).text, 'Model은 내일 교체합니다.');
});

test('`answer-gate` 값이 `off`이면 답변을 그대로 두고 `replace`이면 낱말만 치환한다', () => {
  const text = '스크린숏을 첨부했습니다. 이 보험은 피해자에게 배상할 돈을 보장합니다.';
  assert.deepEqual(prepare(text, {}, { ...RULES, answerGate: 'off' }), { text, prompt: null });
  assert.deepEqual(prepare(text, {}, { ...RULES, answerGate: 'replace' }), { text: text.replace('스크린숏을 첨부했습니다', '스크린샷을 첨부하였습니다'), prompt: null });
});

test('수정한 답변이 초안의 사실과 다르거나 비어 있거나 초안보다 크게 길어졌거나 한국어가 아니면 초안을 표시한다', () => {
  const draft = '원인: 창고 문이 열려 있었습니다. 온도가 올라가 식품 40상자가 상했습니다. 보험사에는 아직 신고하지 못했습니다.';
  const good = '창고 문이 열려 온도가 올라가면서 식품 40상자가 상하였습니다. 다만, 보험사에는 아직 신고하지 못하였습니다.';
  assert.deepEqual(accept(draft, good), { text: good, accepted: true, reason: null });
  for (const [answer, reason] of [
    ['same', /수정할 내용이 없습니다/],
    ['', /비어 있습니다/],
    [good.replace('40', '50'), /초안에 없는 수치/],
    ['창고 문이 열려 온도가 올라가면서 식품 40상자가 상했습니다.', /끝내지 못한 일/],
    [`${good} ${good} ${good}`, /길어졌습니다/],
    ['40 boxes were spoiled.', /한국어 답변이 아닙니다/],
  ]) {
    const result = accept(draft, answer);
    assert.equal(result.text, draft, answer);
    assert.match(result.reason, reason, answer);
  }
  assert.equal(acceptAnswer({ draft, reply: good }, RULES).text, draft, 'Tag가 없으면 초안을 표시합니다');
});

test('수정한 글의 앞뒤 빈 줄은 초안과 같게 둔다', () => {
  assert.equal(accept('\n이 보험은 피해자에게 배상할 돈을 보장합니다.\n\n', '이 보험은 피해자에게 지급할 손해배상금을 보장합니다.').text, '\n이 보험은 피해자에게 지급할 손해배상금을 보장합니다.\n\n');
});

test('습관처럼 붙인 인사만 든 글은 전부 삭제해도 받아들이고, 다른 내용이 든 글을 전부 삭제하면 초안을 표시한다', () => {
  assert.deepEqual(accept('도움이 되었기를 바랍니다.', ''), { text: '', accepted: true, reason: null });
  for (const draft of ['이 보험은 피해자에게 배상할 돈을 보장합니다.', '예약을 변경했습니다. 도움이 되었기를 바랍니다.']) assert.equal(accept(draft, '').text, draft);
});

test('문제가 없던 문장이나 코드가 사라진 답변은 표시하지 않는다', () => {
  const draft = '이 보험은 사고 피해자에게 배상할 돈을 보장합니다. 보장 한도는 가입 금액에 따라 달라집니다.';
  const lost = accept(draft, '이 보험은 사고 피해자에게 지급할 손해배상금을 보장합니다.');
  assert.equal(lost.text, draft);
  assert.match(lost.reason, /사라졌습니다: 보장 한도는 가입 금액에 따라 달라집니다/);
  const joined = '이 보험은 사고 피해자에게 지급할 손해배상금을 보장하며 보장 한도는 가입 금액에 따라 달라집니다.';
  assert.equal(accept(draft, joined).text, joined, '두 문장을 합친 답변입니다');
  const greeting = '이 보험은 사고 피해자에게 배상할 돈을 보장합니다. 도움이 되었기를 바랍니다.';
  const short = '이 보험은 사고 피해자에게 지급할 손해배상금을 보장합니다.';
  assert.equal(accept(greeting, short).text, short, '습관처럼 붙인 인사를 삭제한 답변입니다');
  const asking = '이 보험은 사고 피해자에게 배상할 돈을 보장합니다. 가입 금액을 정해 주십시오.';
  assert.match(accept(asking, short).reason, /묻거나 요청한 내용/);
  const setting = '`limit.json`에서 배상할 돈의 한도를 변경합니다.';
  assert.match(accept(setting, '설정 파일에서 손해배상금의 한도를 변경합니다.').reason, /코드가 사라졌습니다: limit\.json/);
});

test('사용자가 말투를 정한 답변과 사용자의 글을 다듬은 답변에서는 말투를 확인하지 않는다', () => {
  const text = '내일은 상담을 쉬어요. 모레 다시 열어요.';
  assert.match(prepare(text, { request: '휴무 일정을 알려줘.' }).prompt, /말투/);
  assert.match(prepare(text, { request: '휴무 일정을 합니다체로 써줘.' }).prompt, /말투/, '프로젝트의 말투를 말한 요청입니다');
  for (const options of [
    { request: '휴무 일정을 해요체로 써줘.' },
    { request: '조금 더 짧게 써줘.', recent: '휴무 일정을 해요체로 써줘.\n조금 더 짧게 써줘.' },
    { request: '이 문장을 다듬어줘. 내일은 상담을 쉬어요. 모레 다시 열어요.' },
  ]) {
    assert.equal(prepare(text, options).prompt, null, options.request);
    const draft = `원인: 담당자가 휴가를 가요. ${text}`;
    const answer = `담당자가 휴가를 가서 ${text}`;
    assert.equal(accept(draft, answer, options).text, answer, options.request);
  }
});

test('일반 독자가 읽을 글을 부탁한 답변에서는 일상어와 한글로 쓴 용어를 문제로 보지 않는다', () => {
  const text = '서버 점검 때문에 돌려받을 돈이 하루 늦게 입금됩니다.';
  assert.match(prepare(text, { request: '입금이 늦어진 이유를 알려줘.' }).prompt, /환급금/);
  assert.deepEqual(prepare(text, { request: '이용자에게 보낼 글을 써줘.' }), { text, prompt: null });
});

test('묻지 않은 제안은 답변의 마지막 문단에서만 찾는다', () => {
  const offer = '예산안을 승인해 주시면 업체에 바로 안내해 드리겠습니다.';
  assert.equal(prepareAnswer({ text: `${offer}\n\n` }, RULES).prompt, null);
  assert.notEqual(prepareAnswer({ text: offer }, RULES).prompt, null);
});

test('초안에 영어로 쓴 IT 용어를 한글로 변경한 답변은 표시하지 않는다', () => {
  const draft = '원인: index가 누락됐습니다. Staging에 추가했고 오늘 밤에 deploy합니다.';
  const good = 'Index가 누락되어 staging에 추가하였으며 오늘 밤에 deploy합니다.';
  assert.deepEqual(accept(draft, good), { text: good, accepted: true, reason: null });
  const back = accept(draft, 'Index가 누락되어 staging에 추가했으며 오늘 밤에 배포합니다.');
  assert.equal(back.text, draft);
  assert.match(back.reason, /영어로 쓴 IT 용어/);
  const notice = '원인: 예약 화면의 배포가 지연됐습니다. 화면은 내일 오전에 다시 열립니다.';
  const shorter = '예약 화면의 배포가 지연되어 내일 오전에 다시 열립니다.';
  assert.equal(accept(notice, shorter).text, shorter, '초안에 원래 있던 한글 표기는 문제로 보지 않습니다');
});

test('어림하거나 단위를 변경한 수치와 나열한 항목의 개수는 초안에서 나온 값으로 본다', () => {
  assert.equal(changedFacts('절감액은 매월 $302.4입니다.', '매월 약 $300를 절감할 수 있습니다.'), null);
  assert.equal(changedFacts('작업은 90분 걸립니다.', '작업은 약 1.5시간 걸립니다.'), null);
  assert.equal(changedFacts('안내문에서 세 줄(교환 기준, 반품 기준, 상담 시간)을 수정했습니다.', '안내문에서 문구 3건을 수정했습니다.'), null);
  assert.equal(changedFacts('요금은 하루 $10입니다.', '요금은 매월 약 $300입니다.'), null);
  assert.equal(changedFacts('예산은 3,000,000원입니다.', '예산은 300만원입니다.'), null);
  assert.match(changedFacts('절감액은 매월 $302.4입니다.', '매월 약 $400를 절감할 수 있습니다.'), /400/);
  assert.match(changedFacts('장비 2대를 반납하면 매월 약 $600를 절감합니다.', '장비 2대를 반납하면 매월 약 $700를 절감합니다.'), /700/, '대수에 365를 곱한 값은 금액으로 보지 않습니다');
  assert.match(changedFacts('안내문을 수정했습니다.', '안내문에서 문구 7건을 수정했습니다.'), /7/);
});

test('코드, URL, 질문, 확인할 일이 달라진 답변은 표시하지 않는다', () => {
  for (const [draft, next, reason] of [
    ['설정은 다음과 같습니다.\n\n```json\n{ "retry": 3 }\n```', '설정에서 재시도 횟수를 변경합니다.', /코드 블록/],
    ['공지문입니다.\n\n```text\n안녕하세요. 주말에는 상담을 진행하지 않습니다. 평일에 문의해 주십시오.\n```', '안녕하세요. 주말에는 상담을 진행하지 않습니다. 평일에 문의해 주십시오.', /복사해 쓸 글/],
    ['설정 파일을 수정합니다.', '`config.json`을 수정합니다.', /초안에 없는 코드/],
    ['기준은 https://example.com/guide 문서에 있습니다.', '기준은 안내 문서에 있습니다.', /URL/],
    ['예약을 변경했습니다. 기존 예약도 취소할까요?', '예약을 변경했습니다.', /묻거나 요청한 내용/],
    ['예약을 변경했습니다. 인원은 확인이 필요합니다.', '예약을 변경했습니다.', /확인할 일/],
  ]) assert.match(changedFacts(draft, next) ?? '', reason, draft);
  assert.equal(changedFacts('인원은 확인이 필요합니다.', '인원을 확인해야 합니다.'), null);
  assert.equal(changedFacts('기존 데이터는 변경하지 않았습니다. 예약을 이전했습니다.', '예약을 이전했습니다.'), null, '당연히 지킨 조건은 삭제해도 됩니다');
});

test('사용자가 복사해 쓸 글을 담은 코드 블록은 본문으로 보고 프로그램 코드는 본문으로 보지 않는다', () => {
  const notice = '```text\n주말에는 상담을 진행하지 않습니다. 평일에 문의해 주십시오.\n```';
  const code = '```\nconst label = "주말 상담 안내";\nexport default function open() { return label; }\n```';
  assert.deepEqual(fencedBlocks(`${notice}\n\n${code}`).map((block) => block.prose), [true, false]);
  assert.equal(unwrapProse(notice).includes('```'), false);
  assert.ok(unwrapProse(code).includes('```'));
  assert.ok(prepare(notice.replace('주말에는', '사고 피해자에게 배상할 돈을 보장합니다. 주말에는')).prompt !== null, '복사해 쓸 글의 단어도 확인합니다');
  assert.equal(prepare(code).prompt, null);
});

test('규칙 문서를 읽지 못하면 답변을 그대로 두고 확인하지 않는다', () => {
  const none = { ...RULES, source: null };
  assert.deepEqual(answerFor({ action: 'gate' }, none), { gate: 'off' });
  assert.deepEqual(answerFor({ action: 'prepare', text: '스크린숏입니다.' }, none), { text: '스크린숏입니다.', prompt: null });
  assert.deepEqual(answerFor({ action: 'accept', draft: '초안입니다.', reply: '<answer>답변입니다.</answer>' }, none), { text: '초안입니다.', accepted: false });
  assert.deepEqual(answerFor({ action: 'gate' }, RULES), { gate: 'rewrite' });
});

/* ---------------------------------------------------------------------------  Claude Code mod  --------------------------------------------------------------------------- */

let loaded = 0;

/* Mod를 새로 불러와 답변 조각을 차례로 넘기고 화면에 표시되는 조각을 모읍니다. `reply`는 문단을 수정해 달라는 요청에 Claude가 보낸 응답이고 `earlier`는 앞에서 주고받은 메시지입니다. `own`을 주면 프로젝트에 이 script를 설치한 상황을 만듭니다. */
async function show(chunks, { rules = RULES_DOC, reply, agentId, request = '검토 결과를 알려줘.', installed = true, earlier = [], own } = {}) {
  loaded += 1;
  const { register } = await import(`../plugin/korean-answer/hooks/register.mjs?n=${loaded}`);
  const hooks = {};
  register((event, hook) => { hooks[event] = hook; });
  const forks = [];
  const project = scratch();
  if (own !== undefined) {
    mkdirSync(join(project, '.korean-style', 'scripts'), { recursive: true });
    writeFileSync(join(project, '.korean-style', 'scripts', 'answer.mjs'), own);
  }
  const env = { ...process.env, CLAUDE_PROJECT_DIR: project, KOREAN_STYLE_RULES: rules };
  const $ = {
    plugin: { root: join(ROOT, 'plugin', 'korean-answer') },
    /* 이 repository의 상위 directory에 이 도구를 설치한 컴퓨터에서는 mod가 그곳에 설치된 script를 먼저 찾습니다. 이 repository의 script를 확인하도록 repository와 임시 프로젝트가 아닌 곳의 파일은 없는 것으로 봅니다. */
    fs: { exists: async (path) => installed && [ROOT, project].some((dir) => resolve(path).startsWith(dir + sep)) && existsSync(path) },
    process: {
      hookEnv: async () => env,
      run: async ([command, script], { stdin }) => {
        const { status, stdout } = spawnSync(command, [script], { input: stdin, env, encoding: 'utf-8' });
        return { exitCode: status, stdout };
      },
    },
    model: {
      fork: async ({ prompt }) => {
        forks.push(prompt);
        if (reply === undefined) throw new Error('요청하지 못했습니다');
        return { isAnswered: true, text: reply };
      },
    },
    clock: { after: () => ({ cancel() {} }) },
    ui: { status() {} },
    session: { messages: async () => earlier },
  };
  await hooks['prompt.submit']($, { text: request }, async (e) => e);
  const shown = [];
  for await (const chunk of hooks['turn.step']($, { agentId }, async function* () { yield* chunks; })) shown.push(chunk);
  return { shown, forks };
}

const text = (value) => ({ kind: 'text', text: value });
const done = { kind: 'stop', stopReason: 'end_turn' };

test('Mod는 문단이 끝날 때마다 그 문단을 확인해 표시하고 문제가 있는 문단만 Claude에게 수정하게 한다', async () => {
  const pieces = ['검토 결과 공유 드', '립니다. 스크린숏을 첨부했습니다.\n\n이 보험은 사고 피해자에게 ', '배상할 돈을 보장합니다.', '\n\n보험료는 차주 중 확인하겠습니다.'];
  const better = '이 보험은 사고 피해자에게 지급할 손해배상금을 보장합니다.';
  const { shown, forks } = await show([...pieces.map(text), done], { reply: `<answer>${better}</answer>` });
  assert.deepEqual(shown, [text('검토 결과 공유 드립니다. 스크린샷을 첨부하였습니다.\n\n'), text(`${better}\n\n`), text('보험료는 차주 중 확인하겠습니다.'), done]);
  assert.equal(forks.length, 1);
  assert.match(forks[0], /배상할 돈을 보장합니다/);
  assert.doesNotMatch(forks[0], /스크린샷을 첨부하였습니다/, '문제가 없는 문단은 보내지 않습니다');
  const failed = await show([...pieces.map(text), done]);
  assert.equal(failed.shown.filter((chunk) => chunk.kind === 'text').map((chunk) => chunk.text).join(''), pieces.join('').replace('스크린숏을 첨부했습니다', '스크린샷을 첨부하였습니다'), '수정하지 못하면 초안을 표시합니다');
});

test('Mod는 코드 블록을 나누지 않고 글 뒤에 온 조각의 순서를 유지한다', async () => {
  const engine = { kind: 'engine', ref: 1 };
  const code = '설정은 다음과 같습니다.\n\n```yaml\n# 스크린숏\n\nretry: 3\n```\n\n';
  const { shown } = await show([text(code.slice(0, 30)), text(code.slice(30)), engine, { ...text('스크린숏도 첨부했습니다.'), index: 1 }, engine, done]);
  assert.deepEqual(shown, [text('설정은 다음과 같습니다.\n\n'), text(code.slice(code.indexOf('```'))), engine, { ...text('스크린샷도 첨부하였습니다.'), index: 1 }, engine, done]);
});

test('Mod는 습관처럼 붙인 인사만 든 문단을 표시하지 않는다', async () => {
  const { shown } = await show([text('예약을 변경했습니다.\n\n'), text('도움이 되었기를 바랍니다.'), done], { reply: '<answer></answer>' });
  assert.deepEqual(shown, [text('예약을 변경하였습니다.\n\n'), done]);
});

test('Mod는 도구를 호출하기 전의 진행 보고에서 낱말만 치환하고 조각의 순서를 유지한다', async () => {
  const thinking = { kind: 'thinking', text: '생각' };
  const tool = { kind: 'tool', name: 'Read' };
  const { shown, forks } = await show([thinking, text('스크린숏을 확인합니다. 배상할 돈을 계산합니다.'), tool, { kind: 'stop', stopReason: 'tool_use' }]);
  assert.deepEqual(shown.map((chunk) => chunk.kind), ['thinking', 'text', 'tool', 'stop']);
  assert.equal(shown[1].text, '스크린샷을 확인합니다. 배상할 돈을 계산합니다.');
  assert.equal(forks.length, 0);
});

test('Mod는 앞선 요청에서 사용자가 정한 말투를 지킨다', async () => {
  const chunks = [text('내일은 상담을 쉬어요.'), done];
  const reply = '<answer>내일은 상담을 진행하지 않습니다.</answer>';
  const request = '조금 더 짧게 써줘.';
  assert.equal((await show(chunks, { request, reply })).forks.length, 1);
  const { shown, forks } = await show(chunks, { request, reply, earlier: [{ role: 'user', text: '휴무 안내를 해요체로 써줘.' }, { role: 'assistant', text: '내일은 상담을 쉬어요. 모레 다시 열어요.' }] });
  assert.deepEqual([shown, forks], [chunks, []]);
});

test('Mod는 다른 곳에 설치되어 있어도 프로젝트에 설치한 script를 먼저 실행한다', async () => {
  const own = "let input = ''; process.stdin.on('data', (d) => { input += d; }).on('end', () => { const { action, text } = JSON.parse(input); process.stdout.write(JSON.stringify(action === 'gate' ? { gate: 'replace' } : { text: `${text} 프로젝트의 규칙입니다.`, prompt: null })); });\n";
  assert.deepEqual((await show([text('예약을 변경했습니다.'), done], { own })).shown, [text('예약을 변경했습니다. 프로젝트의 규칙입니다.'), done]);
});

test('확인을 끈 프로젝트의 답변, script가 없는 환경의 답변, subagent의 답변은 mod가 확인하지 않고 받은 대로 표시한다', async () => {
  const chunks = [text('스크린숏을 '), text('첨부했습니다.'), done];
  const off = join(scratch(), 'rules.md');
  writeFileSync(off, readFileSync(RULES_DOC, 'utf-8').replace(/^answer-gate: rewrite$/m, 'answer-gate: off'));
  for (const options of [{ rules: off }, { installed: false }, { agentId: 'a1' }]) {
    assert.deepEqual((await show(chunks, options)).shown, chunks, JSON.stringify(options));
  }
  assert.deepEqual((await show(chunks)).shown, [text('스크린샷을 첨부하였습니다.'), done]);
});
