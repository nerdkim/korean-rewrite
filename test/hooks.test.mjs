/* Hook test입니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { commitMessagesIn, formatReviewNotes, newErrors, pullRequestTextsIn, resultOfEdit, reviewNotes } from '../scripts/hooks/pretooluse.mjs';
import { lastAssistantText } from '../scripts/hooks/stop.mjs';
import { messageBody } from '../scripts/hooks/commit-msg.mjs';
import { mergeHookSettings } from '../scripts/install.mjs';
import { loadRules } from '../scripts/lib/rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES = loadRules(join(ROOT, 'docs', 'rules.md'));
const scratch = () => mkdtempSync(join(tmpdir(), 'korean-style-hook-'));

/* Hook을 실제로 띄우고 stdout을 JSON으로 읽습니다. */
function runHook(script, input) {
  const r = spawnSync('node', [join(ROOT, 'scripts', 'hooks', script)], {
    input: JSON.stringify(input),
    encoding: 'utf-8',
    cwd: ROOT,
    env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT },
  });
  assert.equal(r.status, 0, `hook은 언제나 종료 코드 0으로 끝나야 합니다. 이번에는 ${r.status}입니다.`);
  const out = (r.stdout ?? '').trim();
  if (out.length === 0) return null;
  return JSON.parse(out);
}

/* 임시 프로젝트에 파일을 만들고 그 프로젝트에서 hook을 띄웁니다. 편집 전 내용과 비교하려면 실제 파일이 있어야 합니다. `file_path`에는 프로젝트 안의 상대 경로를 넘깁니다. */
function runHookIn(files, input) {
  const project = scratch();
  for (const [name, text] of Object.entries(files)) writeFileSync(join(project, name), text, 'utf-8');
  const r = spawnSync('node', [join(ROOT, 'scripts', 'hooks', 'pretooluse.mjs')], {
    input: JSON.stringify({ ...input, tool_input: { ...input.tool_input, file_path: join(project, input.tool_input.file_path) } }),
    encoding: 'utf-8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: project, KOREAN_STYLE_RULES: join(ROOT, 'docs', 'rules.md') },
  });
  assert.equal(r.status, 0, `hook은 언제나 종료 코드 0으로 끝나야 합니다. 이번에는 ${r.status}입니다.`);
  const out = r.stdout.trim();
  return out.length === 0 ? null : JSON.parse(out);
}

test('Symlink로 건 commit-msg hook도 규칙을 어긴 메시지를 차단한다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  const dir = scratch();
  const link = join(dir, 'commit-msg');
  symlinkSync(join(ROOT, 'scripts', 'hooks', 'commit-msg.mjs'), link);
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ROOT };

  const bad = join(dir, 'bad.txt');
  writeFileSync(bad, 'fix: 결과가 보여집니다\n', 'utf-8');
  const denied = spawnSync('node', [link, bad], { encoding: 'utf-8', cwd: ROOT, env });
  assert.equal(denied.status, 1, `symlink로 실행해도 차단해야 합니다\n${denied.stdout}${denied.stderr}`);
  assert.match(`${denied.stdout}${denied.stderr}`, /double-passive/);

  const good = join(dir, 'good.txt');
  writeFileSync(good, 'fix: 결과가 보입니다\n', 'utf-8');
  const allowed = spawnSync('node', [link, good], { encoding: 'utf-8', cwd: ROOT, env });
  assert.equal(allowed.status, 0, allowed.stdout);
});

test('Import만으로는 hook이 실행되지 않는다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  assert.equal(typeof resultOfEdit, 'function');
  assert.equal(typeof commitMessagesIn, 'function');
  assert.equal(typeof lastAssistantText, 'function');
  assert.equal(typeof messageBody, 'function');
  assert.equal(typeof mergeHookSettings, 'function');
});

test('new_string의 달러 기호를 치환 패턴으로 읽지 않는다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  const path = join(scratch(), 'a.md');
  writeFileSync(path, '앞\n바꿀곳\n뒤\n', 'utf-8');
  const got = resultOfEdit('Edit', { old_string: '바꿀곳', new_string: 'replace(/x/, "$&$1")' }, path);
  assert.ok(got.includes('$&$1'), `달러 기호가 그대로 남아야 하는데 ${JSON.stringify(got)}입니다`);
});

test('이번 요청의 답변을 모두 모은다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  const path = join(scratch(), 'transcript.jsonl');
  const lines = [
    { type: 'assistant', message: { content: [{ type: 'text', text: '지난 turn입니다.' }] } },
    { type: 'user', message: { content: '고쳐 주십시오.' } },
    { type: 'assistant', message: { content: [{ type: 'text', text: '첫 답변입니다.' }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: {} }] } },
    { type: 'assistant', message: { content: [{ type: 'text', text: '둘째 답변입니다.' }] } },
  ];
  writeFileSync(path, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, 'utf-8');
  const got = lastAssistantText(path);
  assert.ok(got.includes('첫 답변입니다'), '같은 요청의 앞선 답변도 모아야 합니다');
  assert.ok(got.includes('둘째 답변입니다'));
  assert.ok(!got.includes('지난 turn'), '마지막 사용자 메시지보다 앞선 답변은 모으지 않아야 합니다');
  assert.ok(got.indexOf('첫 답변') < got.indexOf('둘째 답변'), '순서가 유지되어야 합니다');
});

test('깨진 줄 하나 때문에 transcript 전체를 버리지 않는다', () => {
  const path = join(scratch(), 'transcript.jsonl');
  const good = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: '확인했습니다.' }] } });
  writeFileSync(path, `{깨진 줄\n${good}\n`, 'utf-8');
  assert.equal(lastAssistantText(path), '확인했습니다.');
});

test('transcript 파일이 없으면 null을 돌려준다', () => {
  assert.equal(lastAssistantText(join(scratch(), '없음.jsonl')), null);
});

test('규칙을 어긴 문서 쓰기를 거부한다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: { file_path: join(ROOT, 'docs', '시험.md'), content: '워크플로우를 확인했어요.' },
  });
  assert.ok(out !== null, '거부해야 합니다');
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.ok(out.hookSpecificOutput.permissionDecisionReason.includes('workflow'), '무엇으로 고칠지 말해야 합니다');
});

test('규칙을 지킨 문서 쓰기는 통과시킨다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: { file_path: join(ROOT, 'docs', '시험.md'), content: 'Workflow를 확인했습니다.' },
  });
  assert.equal(out, null, '통과할 때는 아무것도 출력하지 않습니다');
});

test('문서에 IT 용어의 한글 음차를 쓰면 차단하고 일반 독자용 파일에서 규칙을 끄는 방법을 알린다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: { file_path: join(ROOT, 'docs', '시험.md'), content: '테스트를 마친 뒤 서버에 올립니다.' },
  });
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /\[transliteration\] 1줄: .*"테스트" → "test"/);
  assert.equal(reason.split('general-reader -->').length - 1, 1, '규칙을 끄는 방법은 한 번만 알립니다');
});

test('일반 독자용 표시 줄이 있는 문서에서는 IT 용어의 한글 음차를 차단하지 않는다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: {
      file_path: join(ROOT, 'docs', '시험.md'),
      content: '<!-- korean-style: general-reader -->\n# 점검 안내\n\n서버 점검 동안 로그인할 수 없습니다.\n',
    },
  });
  assert.equal(out, null);
});

/* 기존 파일을 고치거나 덮어쓸 때는 이번 편집으로 새로 발생한 오류만 차단합니다. 새 기본 규칙을 도입한 프로젝트에서도 예전 표기가 남은 문서를 고칠 수 있어야 하기 때문입니다. */

/* 셋째 줄에 IT 용어의 한글 음차가 남아 있는 문서입니다. */
const LEGACY_DOC = '# 안내\n\n캐시를 비운 뒤 다시 시도합니다.\n\n둘째 문단입니다.\n';
const editLegacy = (oldString, newString) =>
  runHookIn({ 'a.md': LEGACY_DOC }, { tool_name: 'Edit', tool_input: { file_path: 'a.md', old_string: oldString, new_string: newString } });

test('예전 오류가 남은 파일에서 오류가 없는 문단을 고치는 Edit은 차단하지 않는다', () => {
  assert.equal(editLegacy('둘째 문단입니다.', '둘째 문단을 고쳤습니다.'), null);
});

test('예전 오류 문장을 그대로 둔 채 같은 줄이나 같은 문단을 고치는 Edit은 차단하지 않는다', () => {
  assert.equal(editLegacy('캐시를 비운 뒤 다시 시도합니다.', '캐시를 비운 뒤 다시 시도합니다. 실패하면 알림을 보냅니다.'), null);
  assert.equal(editLegacy('캐시를 비운 뒤 다시 시도합니다.', '캐시를 비운 뒤 다시 시도합니다.\n실패하면 알림을 보냅니다.'), null);
  /* 한 줄에 남은 예전 오류 두 개 가운데 하나만 고칩니다. 규칙을 끄는 방법을 알리는 안내는 처음 나온 음차의 오류에만 붙으므로 첫 음차를 고치면 남은 음차의 오류로 옮겨 갑니다. Hook은 안내가 옮겨 간 오류도 편집 전부터 있던 오류로 봅니다. */
  const fixedOne = runHookIn({ 'a.md': '캐시를 비우고 서버를 다시 시작합니다.\n' }, {
    tool_name: 'Edit',
    tool_input: { file_path: 'a.md', old_string: '캐시를', new_string: 'Cache를' },
  });
  assert.equal(fixedOne, null);
});

test('예전 오류가 남은 파일이어도 이번 편집으로 발생한 오류는 차단하고 그 오류만 알린다', () => {
  const out = editLegacy('둘째 문단입니다.', '서버를 다시 시작합니다.');
  assert.equal(out?.hookSpecificOutput?.permissionDecision, 'deny');
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /\[transliteration\] 5줄: .*"서버" → "server"/);
  assert.doesNotMatch(reason, /캐시/, '편집 전부터 있던 오류는 알리지 않습니다');
});

test('바뀌지 않은 줄에 같은 오류가 있어도 이번에 쓴 줄의 같은 오류는 차단한다', () => {
  for (const [oldString, newString, line] of [
    ['둘째 문단입니다.', '캐시가 비면 다시 채웁니다.', 5],
    ['캐시를 비운 뒤 다시 시도합니다.', '캐시를 비운 뒤 다시 시도합니다.\n캐시가 비면 다시 채웁니다.', 4],
  ]) {
    const out = editLegacy(oldString, newString);
    assert.equal(out?.hookSpecificOutput?.permissionDecision, 'deny', newString);
    assert.match(out.hookSpecificOutput.permissionDecisionReason, new RegExp(`\\[transliteration\\] ${line}줄: .*"캐시" → "cache"`), newString);
  }
});

test('MultiEdit에서도 예전 오류는 차단하지 않고 이번 편집으로 발생한 오류만 차단한다', () => {
  const multiEdit = (edits) => runHookIn({ 'a.md': LEGACY_DOC }, { tool_name: 'MultiEdit', tool_input: { file_path: 'a.md', edits } });
  const edits = [
    { old_string: '# 안내', new_string: '# 다시 시도 안내' },
    { old_string: '둘째 문단입니다.', new_string: '둘째 문단을 고쳤습니다.' },
  ];
  assert.equal(multiEdit(edits), null);
  const out = multiEdit([...edits, { old_string: '둘째 문단을 고쳤습니다.', new_string: '둘째 문단을 고쳤습니다. 결과가 보여집니다.' }]);
  assert.equal(out?.hookSpecificOutput?.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /\[double-passive\] 5줄/);
});

test('Write로 새 파일을 만들면 파일 전체를 검사하고 기존 파일을 덮어쓰면 이번에 발생한 오류만 차단한다', () => {
  const created = runHookIn({}, { tool_name: 'Write', tool_input: { file_path: 'a.md', content: LEGACY_DOC } });
  assert.equal(created?.hookSpecificOutput?.permissionDecision, 'deny');
  assert.match(created.hookSpecificOutput.permissionDecisionReason, /\[transliteration\] 3줄: .*"캐시" → "cache"/);
  const overwrite = (content) => runHookIn({ 'a.md': LEGACY_DOC }, { tool_name: 'Write', tool_input: { file_path: 'a.md', content } });
  assert.equal(overwrite(LEGACY_DOC.replace('둘째 문단입니다.', '둘째 문단을 고쳤습니다.')), null);
  assert.equal(overwrite(`${LEGACY_DOC}\n서버를 다시 시작합니다.\n`)?.hookSpecificOutput?.permissionDecision, 'deny');
});

test('MultiEdit으로 없는 파일을 만들 때도 편집마다 쓴 새 문자열을 검사한다', () => {
  /* 실제로 있었던 결함을 재현합니다. 파일을 읽지 못하면 MultiEdit의 새 문자열을 보지 않고 빈 글을 검사했습니다. */
  const created = [{ old_string: '', new_string: '# 안내\n\n둘째 문단입니다.\n' }];
  const edits = [...created, { old_string: '둘째 문단입니다.', new_string: '캐시를 비운 뒤 다시 시도합니다.' }];
  const after = resultOfEdit('MultiEdit', { edits }, join(scratch(), '없음.md'));
  assert.ok(after.includes('# 안내') && after.includes('캐시를 비운 뒤'), `편집마다 쓴 새 문자열이 모두 들어 있어야 하는데 ${JSON.stringify(after)}입니다`);
  const out = runHookIn({}, { tool_name: 'MultiEdit', tool_input: { file_path: 'a.md', edits } });
  assert.equal(out?.hookSpecificOutput?.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /\[transliteration\] \d+줄: .*"캐시" → "cache"/);
  /* 오류가 없는 글로 새 파일을 만들면 차단하지 않습니다. */
  assert.equal(runHookIn({}, { tool_name: 'MultiEdit', tool_input: { file_path: 'a.md', edits: created } }), null);
});

test('편집 전 파일에서 한 건도 나오지 않던 규칙의 오류는 바뀐 줄의 산문에서 찾지 못해도 이번 편집으로 발생한 오류로 본다', () => {
  /* 일반 독자용 표시 줄을 지우면 문서 전체의 음차가 오류가 됩니다. */
  const notice = '<!-- korean-style: general-reader -->\n# 점검 안내\n\n서버 점검 동안 로그인할 수 없습니다.\n';
  assert.deepEqual(newErrors(notice, notice.replace('점검 동안', '점검 시간에'), RULES, 'doc', 'docs/a.md'), []);
  assert.deepEqual(newErrors(notice, notice.replace('<!-- korean-style: general-reader -->\n', ''), RULES, 'doc', 'docs/a.md').map((v) => v.rule), ['transliteration', 'transliteration']);
  /* 코드 블록 안의 글은 산문만 남길 때 가리지만 가운뎃점 같은 금지 문자는 검사합니다. */
  const sample = '# 예시\n\n```text\n출력입니다.\n```\n';
  const found = newErrors(sample, sample.replace('출력입니다.', 'API·DB 출력입니다.'), RULES, 'doc', 'docs/a.md');
  assert.deepEqual(found.map((v) => [v.rule, v.line]), [['banned-char', 4]]);
});

test('바뀐 줄이 인라인 코드로 시작하고 바로 뒤에 소문자 영어 낱말이 와도 그 낱말을 첫머리로 보지 않는다', () => {
  /* 편집한 뒤의 파일에 오류가 하나라도 있으면 hook은 바뀐 줄만 다시 검사합니다. 이때 hook이 인라인 코드를 미리 공백으로 바꾸면 검사기가 바로 뒤의 낱말을 첫머리로 봅니다. 아래 문서와 소스 주석에 추가한 줄은 파일 전체를 검사하면 오류가 없으므로 바뀐 줄만 검사해도 오류가 없어야 합니다. */
  const before = 'release를 준비합니다.\n\n- 첫 항목입니다.\n';
  assert.deepEqual(newErrors(before, `${before}- \`korean-rewrite\` skill의 참고 파일은 세 개입니다.\n`, RULES, 'doc', 'docs/a.md'), []);
  const source = '// release를 준비합니다.\nconst a = 1;\n';
  assert.deepEqual(newErrors(source, source.replace('const', '// `korean-rewrite` skill을 호출합니다.\nconst'), RULES, 'comment', 'src/a.js'), []);
  /* 바뀐 줄의 첫머리에 소문자로 쓴 영어 낱말은 차단합니다. */
  const found = newErrors(before, `${before}- commit하기 전에 test를 실행합니다.\n`, RULES, 'doc', 'docs/a.md');
  assert.deepEqual(found.map((v) => [v.rule, v.line]), [['lowercase-start', 4]]);
});

test('이름표에 인라인 코드가 들어 있으면 콜론 오류를 한 건만 보고하고 이름표 전체를 보여 준다', () => {
  const found = newErrors('설명입니다.\n', '설명입니다.\n\n`npm` 검증: 통과\n', RULES, 'doc', 'docs/a.md');
  assert.deepEqual(found.map((v) => [v.rule, v.line]), [['colon', 3]]);
  assert.match(found[0].detail, /^"`npm` 검증" 뒤에 콜론/);
});

test('인라인 코드로만 쓴 이름표를 변경하거나 제목 속 인라인 코드를 변경해도 원래 있던 오류를 새로 발생한 오류로 보지 않는다', () => {
  const before = '# 명령\n\n- `npm run install-to -- --target <경로>`: 파일 설치\n- `npm test`: Test 실행\n\n## `npm`으로 설치하기\n';
  assert.deepEqual(newErrors(before, before.replaceAll('npm', 'pnpm'), RULES, 'doc', 'docs/a.md'), []);
  /* 같은 형식의 줄을 새로 추가하면 차단합니다. */
  const found = newErrors(before, before.replace('Test 실행\n', 'Test 실행\n- `npm run doctor`: 설치 상태 확인\n'), RULES, 'doc', 'docs/a.md');
  assert.deepEqual(found.map((v) => [v.rule, v.line]), [['colon', 5]]);
});

test('콜론으로 끝난 긴 문장의 앞부분만 변경하면 원래 있던 오류를 새로 발생한 오류로 보지 않는다', () => {
  /* Hook은 이름표의 끝 30자만 비교합니다. 인라인 코드도 공백으로 바꾸어 길이에 포함합니다. */
  const before = '이미 사용하는 프로젝트에 설치 명령을 실행하면 새로 생성되는 파일과 변경되는 파일은 다음과 같습니다:\n\n이미 설치한 프로젝트에서는 `node scripts/install.mjs --target <경로>`로 다시 설치합니다:\n';
  assert.deepEqual(newErrors(before, before.replaceAll('이미', '현재'), RULES, 'doc', 'docs/a.md'), []);
  /* 콜론 바로 앞의 말을 변경하면 차단합니다. */
  const found = newErrors(before, before.replace('다음과 같습니다', '아래와 같습니다'), RULES, 'doc', 'docs/a.md');
  assert.deepEqual(found.map((v) => [v.rule, v.line]), [['colon', 1]]);
});

/* 이번 편집으로 새로 발생한 오류가 없으면 파일 쓰기를 차단하지 않습니다. 새로 쓴 부분이 review-rules에 든 규칙에 걸리면 Claude에게만 알립니다. */

test('새로 쓴 문서에 번역투로 보이는 곳이 있으면 쓰기를 차단하지 않고 Claude에게 알린다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: { file_path: join(ROOT, 'docs', '시험.md'), content: '값을 변경하는 것이 가능합니다.' },
  });
  assert.ok(out !== null, 'Claude에게 알려야 합니다');
  assert.equal(out.hookSpecificOutput.permissionDecision, undefined, '`allow`를 돌려주면 Claude Code가 사용자 승인 절차를 건너뜁니다');
  assert.match(out.hookSpecificOutput.additionalContext, /\[translationese\] 1줄: .*것이 가능합/);
});

test('이유 문장 바로 뒤 문장을 `그래서`로 시작하면 쓰기를 차단하지 않고 Claude에게 알린다', () => {
  const content = 'Haiku 4.5 ID로 보낸 요청도 Sonnet 5로 호출합니다. 서울에는 Haiku model이 없기 때문입니다. 그래서 서비스는 model ID를 바꾸지 않아도 됩니다.';
  const out = runHook('pretooluse.mjs', { tool_name: 'Write', tool_input: { file_path: join(ROOT, 'docs', '시험.md'), content } });
  assert.equal(out.hookSpecificOutput.permissionDecision, undefined);
  assert.match(out.hookSpecificOutput.additionalContext, /\[adverb-after-reason\] 1줄: .*"따라서"/);
});

test('항목을 새로 넣는 일을 문서에 `더하다`로 쓰면 쓰기를 차단하지 않고 Claude에게 알린다', () => {
  /* CLAUDE.md에 `버그를 고치면 회귀 테스트를 더합니다.`를 적어 둔 프로젝트에서 Claude는 같은 내용의 규칙을 쓸 때 `회귀 테스트를 더합니다`를 따라 썼습니다. Hook은 Claude가 파일을 쓸 때 이런 표현이 있으면 Claude에게 알려 다시 살펴보게 합니다. */
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: { file_path: join(ROOT, 'docs', '시험.md'), content: '버그를 고치면 회귀 test를 더합니다.' },
  });
  assert.ok(out !== null, 'Claude에게 알려야 합니다');
  assert.equal(out.hookSpecificOutput.permissionDecision, undefined);
  assert.match(out.hookSpecificOutput.additionalContext, /\[literal-verb\] 1줄: .*test/);
});

test('바뀌기 전 파일에 있던 경고는 Edit로 그 줄을 고쳐도 다시 알리지 않는다', () => {
  const out = runHookIn({ 'a.md': '# 제목\n\nlog 분석 진행을 통해 원인을 찾았습니다.\n' }, {
    tool_name: 'Edit',
    tool_input: { file_path: 'a.md', old_string: '원인을 찾았습니다.', new_string: '원인을 다시 찾았습니다.' },
  });
  assert.equal(out, null, '이번 편집으로 생긴 표현이 아닙니다');
});

test('review-rules에 없는 규칙의 경고는 알리지 않는다', () => {
  /* 쉼표 수 규칙은 경고 규칙이지만 Claude에게 알리지는 않습니다. */
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: {
      file_path: join(ROOT, 'docs', '시험.md'),
      content: '오늘 deploy를 마쳤고, 남은 것은 보고 하나이며, 확인이 필요하고, 일정은 내일입니다.',
    },
  });
  assert.equal(out, null);
});

test('오류가 있으면 경고는 알리지 않고 쓰기를 거부한다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: { file_path: join(ROOT, 'docs', '시험.md'), content: 'log 분석 진행을 통해 원인을 찾았어요.' },
  });
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(out.hookSpecificOutput.additionalContext, undefined);
});

test('commit 메시지와 사용자에게 보내는 질문에서 나온 경고는 Claude에게 알리지 않는다', () => {
  /* 알림은 도구가 실행된 뒤에 도착하므로 이미 끝난 commit이나 보낸 질문은 고칠 수 없습니다. */
  assert.equal(runHook('pretooluse.mjs', { tool_name: 'Bash', tool_input: { command: 'git commit -m "Log 분석 진행을 통해 원인을 찾음"' } }), null);
  assert.equal(runHook('pretooluse.mjs', {
    tool_name: 'AskUserQuestion',
    tool_input: { questions: [{ question: 'log 분석 진행을 통해 확인할까요?', header: '확인' }] },
  }), null);
});

test('사용자에게 보내는 질문에 쓴 한글 음차는 영어 원어로 치환하고 agent에게 주는 prompt에 쓴 한글 음차는 차단하지 않는다', () => {
  /* 질문과 prompt에는 사용자가 준 글이나 이용자 공지에 담을 사실이 들어 있을 때가 많아서 한글 음차를 썼다는 이유로 차단하지 않습니다. 질문에 쓴 음차는 영어 원어로 치환하고 prompt에 쓴 음차는 그대로 둡니다. */
  const asked = runHook('pretooluse.mjs', {
    tool_name: 'AskUserQuestion',
    tool_input: { questions: [{ question: '서버를 다시 띄울까요?', header: '확인' }] },
  });
  assert.equal(asked.hookSpecificOutput.permissionDecision, undefined);
  assert.equal(asked.hookSpecificOutput.updatedInput.questions[0].question, 'Server를 다시 띄울까요?');
  assert.equal(runHook('pretooluse.mjs', { tool_name: 'Agent', tool_input: { prompt: '이용자 공지 초안을 써 주십시오. 서버 점검 동안 로그인할 수 없다는 내용입니다.' } }), null);
});

/* 편집 전 파일을 만들고 편집을 적용해 전후 내용을 돌려줍니다. */
function edited(name, before, toolName, toolInput) {
  const path = join(scratch(), name);
  writeFileSync(path, before, 'utf-8');
  return { before, after: resultOfEdit(toolName, toolInput, path) };
}

const rulesOf = (before, after, target = 'doc', path = 'docs/a.md') =>
  reviewNotes(before, after, RULES, target, path).map(v => v.rule);

test('MultiEdit로 문단을 옮겨도 원래 있던 경고는 다시 알리지 않는다', () => {
  const moved = edited('a.md', 'log를 보는 것이 가능합니다.\n\n둘째 문단입니다.\n', 'MultiEdit', { edits: [
    { old_string: 'log를 보는 것이 가능합니다.\n\n', new_string: '' },
    { old_string: '둘째 문단입니다.\n', new_string: '둘째 문단입니다.\n\nlog를 보는 것이 가능합니다.\n' },
  ] });
  assert.deepEqual(rulesOf(moved.before, moved.after), []);
  const added = edited('a.md', 'log를 보는 것이 가능합니다.\n', 'MultiEdit', { edits: [
    { old_string: 'log를 보는 것이 가능합니다.\n', new_string: 'log를 보는 것이 가능합니다.\n\n여러 지점들을 확인했습니다.\n' },
  ] });
  assert.deepEqual(rulesOf(added.before, added.after), ['redundant-plural']);
});

test('Write로 기존 파일을 덮어쓰면 원래 있던 경고는 다시 알리지 않는다', () => {
  const before = 'log 분석 진행을 통해 원인을 찾았습니다.\n';
  const notes = reviewNotes(before, `${before}\n여러 지점들을 봤습니다.\n`, RULES, 'doc', 'a.md');
  assert.deepEqual(notes.map(v => [v.rule, v.line]), [['redundant-plural', 3]], '줄 번호는 파일 첫 줄부터 매긴 번호여야 합니다');
});

test('같은 문단에서 바꾸지 않은 줄의 경고는 다시 알리지 않는다', () => {
  assert.deepEqual(rulesOf('log 분석 진행을 통해 원인을 찾았습니다.\n결과를 적었습니다.\n', 'log 분석 진행을 통해 원인을 찾았습니다.\n결과를 다시 적었습니다.\n'), []);
});

test('경고가 있는 문단에 줄만 끼워 넣어도 원래 있던 경고는 다시 알리지 않는다', () => {
  const { before, after } = edited('a.md', 'log를 보는 것이 가능합니다.\n결과를 적었습니다.\n', 'Edit', {
    old_string: '결과를 적었습니다.', new_string: '새 줄을 넣었습니다.\n결과를 적었습니다.',
  });
  assert.deepEqual(rulesOf(before, after), []);
});

test('고친 부분에 주석 표시가 없어도 주석 안의 경고를 알린다', () => {
  /* Edit 도구에는 바꿀 부분만 넘기는 경우가 많아 그 안에 `//`가 없습니다. */
  const { before, after } = edited('a.js', '// 사용자를 조회합니다.\nconst a = 1;\n', 'Edit', {
    old_string: '사용자를 조회합니다.', new_string: '사용자를 조회하는 것이 가능합니다.',
  });
  assert.deepEqual(rulesOf(before, after, 'comment', 'src/a.js'), ['translationese']);
});

test('코드 안의 문자열만 바꾼 소스 편집에는 경고를 알리지 않는다', () => {
  assert.deepEqual(rulesOf("// 주석입니다.\nconst a = '확인';\n", "// 주석입니다.\nconst a = '확인하는 것이 가능합니다';\n", 'comment', 'src/a.js'), []);
});

test('기존 코드 블록 안에 쓴 글의 경고는 Claude에게 알리지 않는다', () => {
  const { before, after } = edited('a.md', '# 제목\n\n```\n예시입니다.\n```\n', 'Edit', {
    old_string: '예시입니다.', new_string: '예시를 바꾸는 것이 가능합니다.',
  });
  assert.deepEqual(rulesOf(before, after), []);
});

test('글 전체를 보는 규칙으로 검사할 때도 인라인 코드 안에 쓴 글은 경고로 알리지 않는다', () => {
  const after = '검사기는 `(즉, 기한이 지났습니다)`와 `(참고로, 접수는 금요일에 마감합니다)`를 찾습니다.\n';
  assert.deepEqual(rulesOf('', after), []);
  /* 인라인 코드로 감싸지 않으면 알립니다. */
  assert.deepEqual(rulesOf('', after.replaceAll('`', '')), ['parenthetical-note']);
});

test('인용 구간 안에 옮겨 적은 글의 경고는 Claude에게 알리지 않는다', () => {
  const quoted = '# 예시\n\n<!-- korean-style-quote -->\n> 예시입니다.\n<!-- /korean-style-quote -->\n';
  assert.deepEqual(rulesOf(quoted, quoted.replace('예시입니다.', '예시를 바꾸는 것이 가능합니다.')), []);
  /* 인용 구간 밖에서 같은 문장을 쓰면 알립니다. */
  assert.deepEqual(rulesOf('# 예시\n\n예시입니다.\n', '# 예시\n\n예시를 바꾸는 것이 가능합니다.\n'), ['translationese']);
});

test('규칙 블록의 번역투 목록에 항목을 추가해도 Claude에게 알리지 않는다', () => {
  /* 규칙 문서를 고치는 것은 설치한 프로젝트에서 규칙을 바꾸는 정상 절차입니다. */
  const before = '# 규칙\n\n```korean-style-rules\ntranslationese-patterns: 를 통해=~해\n```\n';
  assert.deepEqual(rulesOf(before, before.replace('=~해', '=~해, 문서를 통하여서=로'), 'doc', '.korean-style/rules.md'), []);
});

test('review-rules가 비어 있으면 경고를 알리지 않는다', () => {
  /* 이 키가 없는 예전 규칙으로 설치한 프로젝트입니다. */
  assert.deepEqual(reviewNotes('', 'log 분석 진행을 통해 원인을 찾았습니다.', { ...RULES, reviewRules: [] }, 'doc', 'a.md'), []);
});

test('경고가 많으면 앞의 다섯 건만 보여 주고 나머지 건수를 알린다', () => {
  const notes = Array.from({ length: 7 }, (_, i) => ({ rule: 'translationese', line: i + 1, detail: `후보 ${i + 1}` }));
  const text = formatReviewNotes(notes, 'a.md', '.korean-style/scripts/check-korean.mjs');
  assert.match(text, /경고 7건/);
  assert.match(text, /후보 5$/m);
  assert.doesNotMatch(text, /후보 6/);
  assert.match(text, /나머지 2건은 `node \.korean-style\/scripts\/check-korean\.mjs --file a\.md` 명령으로/);
  assert.match(formatReviewNotes(notes, 'docs/my notes.md'), /--file 'docs\/my notes\.md'/, '공백이 든 경로는 따옴표로 감싸야 명령이 그대로 실행됩니다');
});

test('프로젝트 밖의 파일은 검사하지 않는다', () => {
  /* Agent가 컴퓨터 어디에 파일을 쓰든 hook은 실행됩니다. */
  const outside = join(scratch(), 'a.md');
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: { file_path: outside, content: '워크플로우를 확인했어요.' },
  });
  assert.equal(out, null);
});

test('검사 대상이 아닌 확장자의 파일은 보지 않는다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: { file_path: join(ROOT, 'a.png'), content: '워크플로우를 확인했어요.' },
  });
  assert.equal(out, null);
});

test('`_workspace/` 아래에 쓰는 작업 파일은 검사하지 않는다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Write',
    tool_input: { file_path: join(ROOT, '_workspace', 'run', 'note.md'), content: 'API·DB를 확인했어요 ✅' },
  });
  assert.equal(out, null);
});

test('사람이 읽는 도구 입력이 규칙을 어기면 거부한다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'AskUserQuestion',
    tool_input: { questions: [{ question: '당신이 원하는 것은 무엇입니까?', header: '선택' }] },
  });
  assert.ok(out !== null, '거부해야 합니다');
  assert.ok(out.hookSpecificOutput.permissionDecisionReason.includes('당신'));
});

test('subagent에게 주는 한국어 prompt가 규칙을 어기면 거부한다', () => {
  /* Output style은 subagent에 적용되지 않습니다. */
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Task',
    tool_input: { prompt: '결과가 보여집니다. 보고해 주십시오.', subagent_type: 'code-explorer' },
  });
  assert.ok(out !== null, '거부해야 합니다');
  assert.ok(out.hookSpecificOutput.permissionDecisionReason.includes('double-passive'));
});

test('영어로 쓴 subagent prompt는 거부하지 않는다', () => {
  /* 규칙을 어긴 한국어 prompt를 차단하는 것보다 영어 prompt를 통과시키는 것이 더 중요합니다. */
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Task',
    tool_input: { prompt: 'Read scripts/lib/text.mjs and report the sentence splitting contract in detail.' },
  });
  assert.equal(out, null);
});

test('규칙을 지킨 한국어 subagent prompt는 통과시킨다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Task',
    tool_input: { prompt: '이 파일을 읽고 문장 분해 계약을 정확히 보고하십시오. 추측하지 마십시오.' },
  });
  assert.equal(out, null);
});

test('규칙을 어긴 commit 메시지를 거부한다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Bash',
    tool_input: { command: 'git commit -m "비멱등 요청을 재시도 대상에서 제외함"' },
  });
  assert.equal(out?.hookSpecificOutput?.permissionDecision, 'deny');
  assert.ok(out.hookSpecificOutput.permissionDecisionReason.includes('calque'));
});

test('합니다체와 해요체로 쓴 commit 메시지는 거부하지 않고 문장 끝을 `~함`으로 변경해 commit한다', () => {
  for (const [from, want] of [['Workflow를 정리했습니다', 'Workflow를 정리함'], ['Workflow를 정리했어요', 'Workflow를 정리함']]) {
    const out = runHook('pretooluse.mjs', { tool_name: 'Bash', tool_input: { command: `git commit -m "${from}"` } });
    assert.equal(out?.hookSpecificOutput?.permissionDecision, undefined);
    assert.equal(out.hookSpecificOutput.updatedInput.command, `git commit -m "${want}"`);
    assert.match(out.hookSpecificOutput.additionalContext, /→ "함" 1곳/);
  }
});

test('`gh pr merge`에 적은 제목과 본문은 commit 메시지로 보고 PR 설명과 comment는 합니다체를 유지한다', () => {
  const commandOf = (command) => runHook('pretooluse.mjs', { tool_name: 'Bash', tool_input: { command } })?.hookSpecificOutput?.updatedInput?.command ?? command;
  assert.equal(commandOf('gh pr merge 12 --squash --subject "fix: 재시도 추가" --body "재시도를 추가합니다."'), 'gh pr merge 12 --squash --subject "fix: 재시도 추가" --body "재시도를 추가함."');
  assert.equal(commandOf('gh pr create --title "재시도 추가" --body "재시도를 추가합니다."'), 'gh pr create --title "재시도 추가" --body "재시도를 추가합니다."');
  assert.equal(commandOf('gh pr comment 12 --body "재시도를 추가했습니다."'), 'gh pr comment 12 --body "재시도를 추가하였습니다."');
});

test('git commit이 아닌 Bash 명령은 보지 않는다', () => {
  const out = runHook('pretooluse.mjs', { tool_name: 'Bash', tool_input: { command: 'ls -la 워크플로우' } });
  assert.equal(out, null);
});

/* Claude Code가 commit할 때 쓰는 형태입니다. */
const HEREDOC_COMMIT = (body) => `git commit -m "$(cat <<'EOF'\n${body}\nEOF\n)"`;

test('commit 메시지에 Claude Code 생성 표시가 있으면 거부한다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Bash',
    tool_input: { command: HEREDOC_COMMIT('feat: login API에 rate limit 추가\n\n한도를 넘으면 429를 반환합니다.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>') },
  });
  assert.equal(out?.hookSpecificOutput?.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /ai-attribution/);
});

test('사용자가 정한 공동 작성자 줄은 commit 메시지에 남겨도 된다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Bash',
    tool_input: { command: HEREDOC_COMMIT('feat: login API에 rate limit 추가\n\n한도를 넘으면 429를 반환함.\n\nCo-Authored-By: mikdren <bot-sidekick@nerd.kim>') },
  });
  assert.equal(out, null);
});

test('Commit 메시지에 쓴 IT 용어의 한글 음차는 거부하지 않고 영어 원어로 치환한다', () => {
  const out = runHook('pretooluse.mjs', { tool_name: 'Bash', tool_input: { command: HEREDOC_COMMIT('fix: 캐시 무효화 순서 수정') } });
  assert.equal(out?.hookSpecificOutput?.permissionDecision, undefined);
  assert.equal(out.hookSpecificOutput.updatedInput.command, HEREDOC_COMMIT('fix: cache 무효화 순서 수정'));
  assert.match(out.hookSpecificOutput.additionalContext, /"캐시" → "cache" 1곳/);
});

test('gh 명령에서 PR과 issue의 제목, 설명, comment를 모두 뽑는다', () => {
  assert.deepEqual(pullRequestTextsIn('gh pr create --title "제목입니다" --body "본문입니다"'), ['제목입니다', '본문입니다']);
  assert.deepEqual(pullRequestTextsIn("gh pr create -t '제목입니다' -b '본문입니다'"), ['제목입니다', '본문입니다']);
  assert.deepEqual(pullRequestTextsIn('gh pr edit 12 --body="고친 본문입니다"'), ['고친 본문입니다']);
  assert.deepEqual(pullRequestTextsIn('gh pr comment 12 --body "의견입니다"'), ['의견입니다']);
  assert.deepEqual(pullRequestTextsIn('gh pr review 12 --approve -b "확인했습니다"'), ['확인했습니다']);
  assert.deepEqual(pullRequestTextsIn('gh issue create --title "제목입니다" --body "본문입니다"'), ['제목입니다', '본문입니다']);
  const heredoc = pullRequestTextsIn(`gh pr create --title "제목입니다" --body "$(cat <<'EOF'\n## 변경 내용\n\n- 재시도를 추가했습니다.\nEOF\n)"`);
  assert.equal(heredoc.length, 2);
  assert.ok(heredoc[1].includes('- 재시도를 추가했습니다.'));
});

test('PR과 issue에 글을 쓰지 않는 명령에서는 아무것도 뽑지 않는다', () => {
  for (const command of ['gh pr view 12', 'gh pr list --search "본문입니다"', 'echo --body "본문입니다"', 'gh pr checkout 12', undefined]) {
    assert.deepEqual(pullRequestTextsIn(command), [], String(command));
  }
});

test('`create` 대신 `new`로 쓴 gh 명령에서도 글을 뽑고 merge commit 메시지와 표준 입력으로 넘긴 PR 설명도 뽑는다', () => {
  assert.deepEqual(pullRequestTextsIn('gh pr new --title "제목입니다" --body "본문입니다"'), ['제목입니다', '본문입니다']);
  assert.deepEqual(pullRequestTextsIn('gh issue new -t "제목입니다" -b "본문입니다"'), ['제목입니다', '본문입니다']);
  const merge = 'gh pr merge 12 --squash --subject "merge 커밋 제목입니다" --body "merge 커밋 본문입니다"';
  assert.deepEqual(commitMessagesIn(merge), ['merge 커밋 제목입니다', 'merge 커밋 본문입니다']);
  assert.deepEqual(pullRequestTextsIn(merge), [], 'merge commit의 메시지는 PR에 올리는 글로 보지 않습니다');
  assert.deepEqual(pullRequestTextsIn('gh pr comment 12 -b의견을남겼습니다'), ['의견을남겼습니다']);
  assert.deepEqual(pullRequestTextsIn("gh pr create --title \"제목입니다\" --body-file - <<'EOF'\n본문입니다.\nEOF"), ['제목입니다', '본문입니다.']);
});

test('commit 메시지를 option에 붙여 쓰거나 ANSI-C 따옴표나 줄을 이은 큰따옴표로 감싸도 뽑고 trailer와 표준 입력으로 넘긴 메시지도 뽑는다', () => {
  assert.deepEqual(commitMessagesIn('git commit -m로그를통해원인을찾았습니다'), ['로그를통해원인을찾았습니다']);
  assert.deepEqual(commitMessagesIn('git commit -am메시지입니다'), ['메시지입니다']);
  assert.deepEqual(commitMessagesIn("git commit -m $'첫 줄입니다.\\n\\n둘째 줄입니다.'"), ['첫 줄입니다.\n\n둘째 줄입니다.']);
  assert.deepEqual(commitMessagesIn('git commit -m "첫 줄입니다. \\\n이어지는 줄입니다."'), ['첫 줄입니다. 이어지는 줄입니다.']);
  assert.deepEqual(commitMessagesIn('git commit -m "제목입니다" --trailer "Co-Authored-By: Claude <noreply@anthropic.com>"'), ['제목입니다', 'Co-Authored-By: Claude <noreply@anthropic.com>']);
  assert.deepEqual(commitMessagesIn("git commit -F - <<'EOF'\nfeat: 재시도 추가\n\n본문입니다.\nEOF"), ['feat: 재시도 추가\n\n본문입니다.']);
  assert.deepEqual(commitMessagesIn('git -C sub commit -m "하위 저장소에서 커밋합니다"'), ['하위 저장소에서 커밋합니다']);
});

test('따옴표 안이나 heredoc 본문에 든 명령과 뒤에 이어진 다른 명령의 option에서는 글을 뽑지 않는다', () => {
  const quiet = [
    `echo 'gh pr create --title "릴리스" --body "배포를 준비했어요"' >> /tmp/notes.txt`,
    `cat > /tmp/pr.sh <<'EOF'\ngh pr create --title "릴리스" --body "배포를 준비했어요"\nEOF`,
    `echo "git commit -m '예시 메시지예요'"`,
    'git log --grep commit -m 1',
  ];
  for (const command of quiet) {
    assert.deepEqual([...commitMessagesIn(command), ...pullRequestTextsIn(command)], [], command);
  }
  assert.deepEqual(pullRequestTextsIn('gh pr create --title "제목입니다" --body "본문입니다" && git checkout -b 새브랜치'), ['제목입니다', '본문입니다']);
  assert.deepEqual(commitMessagesIn('git add . && git commit -m "메시지입니다" && gh pr create -b "본문입니다"'), ['메시지입니다']);
});

test('닫히지 않은 heredoc이 아주 길어도 명령을 빨리 읽는다', () => {
  /* 정규 표현식이 backtracking에 빠지면 hook이 멈췄다가 예외로 끝납니다. 그러면 명령은 검사 없이 통과합니다. */
  const command = `git commit -m "$(cat <<'EOF'${'\n'.repeat(3400)}EOF${' '.repeat(3400)}x`;
  const started = process.hrtime.bigint();
  commitMessagesIn(command);
  pullRequestTextsIn(command.replace('git commit -m', 'gh pr create --title "t" --body'));
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  assert.ok(ms < 1000, `${ms.toFixed(0)}ms 걸렸습니다`);
});

test('PR 설명에 규칙 위반이나 생성 표시가 있으면 거부한다', () => {
  const body = '## 변경 내용\n\n- 결제 client에 재시도를 추가했습니다.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)';
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Bash',
    tool_input: { command: `gh pr create --title "결제 재시도 추가" --body "$(cat <<'EOF'\n${body}\nEOF\n)"` },
  });
  assert.equal(out?.hookSpecificOutput?.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /ai-attribution/);
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /PR/);
});

test('규칙을 지킨 PR 설명은 통과시킨다', () => {
  const out = runHook('pretooluse.mjs', {
    tool_name: 'Bash',
    tool_input: { command: 'gh pr create --title "결제 재시도 추가" --body "결제 client에 재시도를 추가하였습니다."' },
  });
  assert.equal(out, null);
});

/* Shell 명령으로 파일을 쓰는 경우를 확인하는 test입니다. 전에는 PreToolUse hook이 `Write`와 `Edit` 계열 도구로 쓰는 것만 파일 쓰기로 봤습니다. */

/* Bash 명령 하나를 hook에 넣고 거부되었는지 돌려줍니다. */
function bashDenied(command) {
  const out = runHook('pretooluse.mjs', { tool_name: 'Bash', cwd: ROOT, tool_input: { command } });
  return out !== null && out.hookSpecificOutput?.permissionDecision === 'deny';
}

test('Heredoc으로 검사 대상 문서를 쓰면 거부한다', () => {
  assert.ok(bashDenied('cat > notes/x.md <<EOF\n본문입니다\nEOF'));
});

test('>>로 검사 대상 문서에 덧붙이면 거부한다', () => {
  assert.ok(bashDenied('echo hi >> README.md'));
});

test('sed -i로 규칙 문서를 고치면 거부한다', () => {
  assert.ok(bashDenied("sed -i 's/a/b/' docs/rules.md"));
});

test('tee로 소스 파일을 쓰면 거부한다', () => {
  assert.ok(bashDenied('echo x | tee scripts/lib/new.mjs'));
});

test('검사 대상이 아닌 확장자의 파일로 내보내면 통과시킨다', () => {
  assert.ok(!bashDenied('node scripts/check-korean.mjs --all > out.log'));
});

test('프로젝트 밖의 파일로 내보내면 통과시킨다', () => {
  assert.ok(!bashDenied('npm run gate > /tmp/out.txt 2>&1'));
  assert.ok(!bashDenied('cat > /tmp/scratch.md <<EOF\n아무 내용\nEOF'));
});

test('/dev/null이나 파일 서술자로 보내는 redirection은 검사할 파일에 쓰는 것으로 보지 않는다', () => {
  assert.ok(!bashDenied('git diff > /dev/null'));
  assert.ok(!bashDenied('node scripts/gate.mjs 2>&1 | tail -5'));
});

test('읽기만 하는 명령은 통과시킨다', () => {
  assert.ok(!bashDenied('cat docs/rules.md | head -20'));
  assert.ok(!bashDenied("sed -n '1,20p' docs/rules.md"));
  assert.ok(!bashDenied("grep -rn 'foo' docs/ | head"));
});

test('Shell이 확장할 부분이 남은 경로는 건너뛴다', () => {
  /* 임시 directory를 가리키는 변수가 든 경로를 hook이 프로젝트 안의 소스 파일로 본 적이 있습니다. */
  assert.ok(!bashDenied('cat > $SCRATCH/probe.mjs <<EOF\n내용\nEOF'));
  assert.ok(!bashDenied('echo x > ~/notes.md'));
});

test('heredoc 본문 안의 부등호를 redirection으로 읽지 않는다', () => {
  /* 본문에 Markdown 인용문이 들어 있는 경우입니다. */
  assert.ok(!bashDenied('cat > /tmp/a.txt <<EOF\n> docs/rules.md 를 보십시오\nEOF'));
});

test('깨진 입력을 받아도 종료 코드 0으로 끝난다', () => {
  const r = spawnSync('node', [join(ROOT, 'scripts', 'hooks', 'pretooluse.mjs')], {
    input: '이것은 JSON이 아닙니다',
    encoding: 'utf-8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT },
  });
  assert.equal(r.status, 0);
});

test('git commit 명령에서 메시지를 모두 뽑는다', () => {
  assert.deepEqual(commitMessagesIn('git commit -m "첫 문단" -m "둘째 문단"'), ['첫 문단', '둘째 문단']);
  assert.deepEqual(commitMessagesIn("git commit -m '작은따옴표'"), ['작은따옴표']);
  assert.deepEqual(commitMessagesIn('git commit --message="긴 형태"'), ['긴 형태']);
  assert.deepEqual(commitMessagesIn('git add . && git commit -m "이어 쓴 명령"'), ['이어 쓴 명령']);
  assert.deepEqual(commitMessagesIn('git commit --message "공백으로 띄운 긴 형태"'), ['공백으로 띄운 긴 형태']);
  assert.deepEqual(commitMessagesIn('git commit -am "모두 담았습니다"'), ['모두 담았습니다']);
  const body = 'feat: 재시도 추가\n\n결제 클라이언트가 "일시적 오류"를 받으면 다시 요청합니다.';
  assert.deepEqual(commitMessagesIn(`git commit -m "$(cat <<'EOF'\n${body}\nEOF\n)"`), [body], 'heredoc 본문의 큰따옴표에서 값이 끊기면 안 됩니다');
});

test('commit이 아닌 명령에서는 아무것도 뽑지 않는다', () => {
  assert.deepEqual(commitMessagesIn('echo -m "확인"'), []);
  assert.deepEqual(commitMessagesIn(undefined), []);
});

test('메시지 파일에서 git 안내 주석을 지운다', () => {
  const raw = ['확인했습니다.', '# 이 줄은 git이 쓴 안내입니다.', '', '로그인 오류(#123)를 고쳤습니다.'].join('\n');
  const body = messageBody(raw);
  assert.ok(!body.includes('git이 쓴 안내'));
  assert.ok(body.includes('#123'), '줄 가운데에 있는 #123은 메시지의 일부입니다');
});

function transcriptWith(text) {
  const path = join(scratch(), 'transcript.jsonl');
  writeFileSync(path, `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } })}\n`, 'utf-8');
  return path;
}

test('transcript 파일이 없어도 hook 입력으로 받은 마지막 답변을 검사한다', () => {
  const out = runHook('stop.mjs', { last_assistant_message: '작업이 완료됬습니다.', stop_hook_active: false });
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /known-typo/);
});

test('hook 입력에 마지막 답변이 있으면 transcript 파일의 답변 대신 그 답변을 검사한다', () => {
  assert.equal(runHook('stop.mjs', { transcript_path: transcriptWith('결과가 보여집니다.'),
    last_assistant_message: '결과가 보입니다.', stop_hook_active: false }), null);
});

test('경고만 있는 답변이면 다시 쓰라고 요구하지 않는다', () => {
  assert.equal(runHook('stop.mjs', { last_assistant_message: 'API로 확인하는 것이 가능했습니다.' }), null);
});

test('답변에 쓴 IT 용어의 한글 음차는 경고로만 보고 다시 쓰라고 요구하지 않는다', () => {
  /* 답변에는 이용자 공지 초안이나 사용자가 준 글을 다듬은 결과가 들어 있을 때가 많습니다. 검사기는 이런 글을 가려내지 못하므로 답변에 쓴 음차는 경고로만 보고합니다. */
  assert.equal(runHook('stop.mjs', { last_assistant_message: '서버 점검 동안 로그인할 수 없다는 공지 초안입니다.' }), null);
});

test('hook 입력으로 마지막 답변을 받아도 다시 쓰라고 한 번만 요구한다', () => {
  assert.equal(runHook('stop.mjs', { last_assistant_message: '작업이 완료됬습니다.', stop_hook_active: true }), null);
});

test('도구 결과를 새 사용자 요청으로 오인하지 않는다', () => {
  const path = join(scratch(), 'tool-results.jsonl');
  const entries = [
    { type: 'user', message: { content: '확인해 주세요.' } },
    { type: 'assistant', message: { content: '먼저 살펴보겠습니다.' } },
    { type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } },
    { type: 'assistant', message: { content: '확인했습니다.' } },
  ];
  writeFileSync(path, entries.map(e => JSON.stringify(e)).join('\n'));
  assert.equal(lastAssistantText(path), '먼저 살펴보겠습니다.\n\n확인했습니다.');
});

test('Claude Code가 Task 대신 쓰는 Agent 도구에서도 오류를 검사한다', () => {
  const out = runHook('pretooluse.mjs', { tool_name: 'Agent', tool_input: { prompt: '결과가 보여집니다.' } });
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /double-passive/);
});

test('규칙을 어긴 답변이면 다시 쓰라고 요구한다', () => {
  const path = transcriptWith('당신이 요청한 대로 워크플로우를 정리했어요.');
  const out = runHook('stop.mjs', { transcript_path: path, stop_hook_active: false });
  assert.ok(out !== null, '다시 쓰라고 요구해야 합니다');
  assert.equal(out.decision, 'block');
  assert.ok(out.reason.includes('당신'));
  assert.ok(out.reason.includes('--explain'), '어디서 규칙을 볼지 알려 주어야 합니다');
});

test('규칙을 지킨 답변이면 다시 쓰라고 요구하지 않는다', () => {
  const path = transcriptWith('요청한 대로 workflow를 정리했습니다.');
  assert.equal(runHook('stop.mjs', { transcript_path: path, stop_hook_active: false }), null);
});

test('Stop hook이 이미 한 번 다시 쓰게 한 답변에는 또 요구하지 않는다', () => {
  /* 이 검사가 없으면 지킬 수 없는 규칙 하나 때문에 hook이 끝없이 다시 쓰라고 요구합니다. */
  const path = transcriptWith('당신이 요청한 것입니다.');
  assert.equal(runHook('stop.mjs', { transcript_path: path, stop_hook_active: true }), null);
});

test('hook 입력에 transcript 경로도 마지막 답변도 없으면 아무 일도 하지 않는다', () => {
  assert.equal(runHook('stop.mjs', { stop_hook_active: false }), null);
});

/* ---------------------------------------------------------------------------  git commit-msg hook  --------------------------------------------------------------------------- */

function runCommitMsg(body) {
  const path = join(scratch(), 'COMMIT_EDITMSG');
  writeFileSync(path, body, 'utf-8');
  return spawnSync('node', [join(ROOT, 'scripts', 'hooks', 'commit-msg.mjs'), path], {
    encoding: 'utf-8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT },
  });
}

test('commit-msg hook은 규칙을 어긴 메시지면 commit을 멈춘다', () => {
  const r = runCommitMsg('fix: 비멱등 요청 제외\n\n# 안내\n');
  assert.equal(r.status, 1, 'commit을 멈춰야 합니다');
  assert.ok(r.stderr.includes('멱등하지 않은'), '무엇으로 고칠지 말해야 합니다');
});

test('commit-msg hook은 합니다체로 쓴 본문의 문장 끝을 `~함`으로 변경하고 commit을 통과시킨다', () => {
  const path = join(scratch(), 'COMMIT_EDITMSG');
  writeFileSync(path, 'fix: 만료된 token 재사용 차단\n\nToken을 저장하기 전에 만료 시간을 확인합니다.\n\n# 이 줄은 commit되지 않습니다.\n', 'utf-8');
  const r = spawnSync('node', [join(ROOT, 'scripts', 'hooks', 'commit-msg.mjs'), path], { encoding: 'utf-8', env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(path, 'utf-8'), 'fix: 만료된 token 재사용 차단\n\nToken을 저장하기 전에 만료 시간을 확인함.\n\n# 이 줄은 commit되지 않습니다.\n');
});

test('commit-msg hook은 규칙을 지킨 메시지를 통과시킨다', () => {
  assert.equal(runCommitMsg('fix: workflow를 정리했습니다\n').status, 0);
});

test('메시지 파일 없이 호출되면 통과시킨다', () => {
  const r = spawnSync('node', [join(ROOT, 'scripts', 'hooks', 'commit-msg.mjs')], { encoding: 'utf-8' });
  assert.equal(r.status, 0);
});

test('설치할 때 원래 있던 hook을 지우지 않는다', () => {
  const mine = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo 남의 hook' }] }] }, env: { FOO: 'bar' } };
  const { settings, added } = mergeHookSettings(mine);
  assert.deepEqual(added, ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'Stop', 'SubagentStop']);
  assert.equal(settings.hooks.Stop.length, 3);
  assert.equal(settings.hooks.Stop[0].hooks[0].command, 'echo 남의 hook');
  assert.equal(settings.env.FOO, 'bar');
});

test('설치를 두 번 해도 hook 항목 수가 증가하지 않는다', () => {
  const once = mergeHookSettings({}).settings;
  const twice = mergeHookSettings(once);
  assert.equal(twice.added.length, 0);
  assert.equal(twice.settings.hooks.SessionStart.length, 1);
  assert.equal(twice.settings.hooks.UserPromptSubmit.length, 1);
  assert.equal(twice.settings.hooks.PreToolUse.length, 1);
  assert.equal(twice.settings.hooks.Stop.length, 2);
  assert.equal(twice.settings.hooks.SubagentStop.length, 1);
});

test('검토 hook은 Stop과 SubagentStop에서 background로 실행되고 지적을 Claude에게 전할 수 있는 hook으로 등록된다', () => {
  const { settings } = mergeHookSettings({});
  for (const event of ['Stop', 'SubagentStop']) {
    const review = settings.hooks[event].map((entry) => entry.hooks[0]).find((hook) => hook.command.includes('review.mjs'));
    assert.ok(review, event);
    assert.equal(review.asyncRewake, true);
    assert.ok(review.timeout >= 120);
  }
  const stop = settings.hooks.Stop.map((entry) => entry.hooks[0]).find((hook) => hook.command.includes('stop.mjs'));
  assert.equal(stop.asyncRewake, undefined);
});

test('0.3 버전을 설치한 프로젝트에 새 버전을 설치하면 자동 업데이트 hook과 검토 hook만 추가된다', () => {
  const legacy = { hooks: {
    UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/.korean-style/scripts/hooks/userprompt.mjs"' }] }],
    PreToolUse: [{ matcher: 'Write', hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/.korean-style/scripts/hooks/pretooluse.mjs"' }] }],
    Stop: [{ hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/.korean-style/scripts/hooks/stop.mjs"' }] }],
  } };
  const { settings, added } = mergeHookSettings(legacy);
  assert.deepEqual(added, ['SessionStart', 'Stop', 'SubagentStop']);
  assert.equal(settings.hooks.Stop.length, 2);
  assert.equal(settings.hooks.PreToolUse.length, 1);
});
