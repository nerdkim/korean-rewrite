/* 정해진 낱말을 자동으로 치환하는 동작을 확인합니다. */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { autoReplace, blockingViolations, checkText } from '../scripts/lib/check.mjs';
import { verbForms } from '../scripts/lib/conjugate.mjs';
import { describeChanges, fitParticle, wordsIn } from '../scripts/lib/replace.mjs';
import { replacedCommand } from '../scripts/hooks/pretooluse.mjs';
import { loadRules, parseRuleBlock } from '../scripts/lib/rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RULES_DOC = join(ROOT, 'docs', 'rules.md');
const RULES = loadRules(RULES_DOC);
/* 낱말 치환을 확인하는 test의 문장에는 `했습니다`가 많이 나옵니다. 그래서 과거형 표를 비운 규칙으로 확인하고, 과거형 치환은 `answered`로 따로 확인합니다. */
const WORDS = { ...RULES, pastTenseForms: new Map() };
const replaced = (text, target = 'chat', options = {}) => autoReplace(text, WORDS, target, options).text;
const answered = (text, options = {}) => autoReplace(text, RULES, 'chat', options).text;
const errors = (text, target = 'chat', options = {}) => blockingViolations(checkText(text, RULES, target, options)).map((v) => v.rule);

const temporary = [];
after(() => temporary.forEach((path) => rmSync(path, { recursive: true, force: true })));
function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'korean-style-replace-'));
  temporary.push(dir);
  return dir;
}

/* 임시 프로젝트에서 script를 실행합니다. */
function run(script, args, { project = scratch(), input = '', rules = RULES_DOC } = {}) {
  return spawnSync('node', [join(ROOT, 'scripts', script), ...args], {
    input, encoding: 'utf-8', cwd: project, env: { ...process.env, CLAUDE_PROJECT_DIR: project, KOREAN_STYLE_RULES: rules },
  });
}

/* PreToolUse hook을 실행하고 출력을 돌려줍니다. `file_path`에는 임시 프로젝트를 기준으로 한 상대 경로를 적습니다. 이 함수가 그 경로를 절대 경로로 바꿔 hook에 넘깁니다. */
function preToolUse(toolName, toolInput, { files = {}, prompt = '', mode, ...options } = {}) {
  const project = scratch();
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(project, name)), { recursive: true });
    writeFileSync(join(project, name), text, 'utf-8');
  }
  const transcript = join(project, 'transcript.jsonl');
  writeFileSync(transcript, `${JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } })}\n`);
  const input = toolInput.file_path === undefined ? toolInput : { ...toolInput, file_path: join(project, toolInput.file_path) };
  const r = run('hooks/pretooluse.mjs', [], { project, input: JSON.stringify({ tool_name: toolName, tool_input: input, transcript_path: transcript, permission_mode: mode }), ...options });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim() === '' ? null : JSON.parse(r.stdout).hookSpecificOutput;
}

test('지정한 낱말을 치환하면서 바로 뒤의 조사를 새 낱말의 받침에 맞게 수정한다', () => {
  assert.equal(replaced('첨부한 스크린숏을 확인해 주십시오.'), '첨부한 스크린샷을 확인해 주십시오.');
  assert.equal(replaced('핵심 콘셉트여서 유지합니다.'), '핵심 컨셉이어서 유지합니다.');
  assert.equal(replaced('버젼을 확인하고 메세지가 표시되는지 확인합니다.'), '버전을 확인하고 메시지가 표시되는지 확인합니다.');
  assert.equal(replaced('확인할께요. 완료됬습니다.'), '확인할게요. 완료됐습니다.');
  for (const [rest, from, to, want] of [
    ['을', '컨셉', '콘셉트', '를'], ['이', '컨셉', '콘셉트', '가'], ['은', '컨셉', '콘셉트', '는'], ['과', '컨셉', '콘셉트', '와'], ['으로', '컨셉', '콘셉트', '로'],
    ['이라는', '컨셉', '콘셉트', '라는'], ['이었습니다', '컨셉', '콘셉트', '였습니다'], ['입니다', '컨셉', '콘셉트', '입니다'], ['에서', '컨셉', '콘셉트', '에서'],
    ['를', '콘셉트', '컨셉', '을'], ['가', '콘셉트', '컨셉', '이'], ['로', '콘셉트', '컨셉', '으로'], ['로', '콘셉트', '파일', '로'], ['으로', '컨셉', '파일', '로'],
    ['여서', '콘셉트', '컨셉', '이어서'], ['여야', '콘셉트', '컨셉', '이어야'], ['이어서', '컨셉', '콘셉트', '여서'], ['죠', '콘셉트', '컨셉', '이죠'],
    ['가능', '콘셉트', '컨셉', '가능'], ['이후', '컨셉', '콘셉트', '이후'],
  ]) assert.equal(fitParticle(rest, from, to), want, `${from} → ${to} 뒤의 ${rest}`);
});

test('인라인 코드, 코드 블록, 따옴표 안, URL, 경로, 파일 이름, link 주소, 회사 이름에 있는 낱말과 다른 낱말의 일부는 치환하지 않는다', () => {
  for (const text of [
    '`스크린숏`은 표기 예입니다.',
    '```js\nconst name = "스크린숏";\n```',
    '표기는 "스크린숏"으로 남아 있습니다.',
    '파일은 images/스크린숏.png에 있습니다.',
    '스크린숏_1.png 파일을 여십시오.',
    'https://example.com/스크린숏 주소를 여십시오.',
    '주식회사 하늘컨텐츠와 계약했습니다.',
    '하늘컨텐츠(주)에 문의했습니다.',
    '풀스크린 숏폼 광고입니다.',
  ]) {
    assert.equal(replaced(text), text);
    assert.equal(replaced(text, 'doc'), text);
  }
  assert.equal(replaced('[스크린숏](docs/스크린숏.md)을 확인합니다.', 'doc'), '[스크린샷](docs/스크린숏.md)을 확인합니다.');
});

test('명령 실행 결과를 옮긴 코드 블록 안의 낱말은 치환하지 않고 표기와 말투도 검사하지 않는다', () => {
  for (const fence of ['```\n오류: 디렉터리를 찾을 수 없습니다. 스크립트를 고치십시오.\n```', '```console\n$ ls docs\n디렉터리가 비어 있어요.\n```']) {
    const text = `실행 결과는 다음과 같습니다.\n\n${fence}\n`;
    assert.equal(replaced(text), text);
    for (const target of ['chat', 'doc']) assert.deepEqual(errors(text, target), [], `${target}: ${fence}`);
  }
  const notice = '메신저에 올릴 글입니다.\n\n```\n점검 화면의 스크린숏을 첨부합니다. 확인한 뒤 답장해 주십시오.\n```\n';
  assert.equal(replaced(notice), notice.replace('스크린숏', '스크린샷'), '사용자가 복사해 쓸 글은 치환합니다');
});

test('사용자가 요청에 직접 쓴 낱말은 치환하지 않고 오류로도 보고하지 않는다', () => {
  const keep = wordsIn('스크린숏이 맞는 표기야?', RULES);
  assert.deepEqual([...keep], ['스크린숏']);
  const answer = '규범 표기는 스크린숏입니다. 이 프로젝트에서는 다른 표기를 씁니다.';
  assert.equal(replaced(answer, 'chat', { keep }), answer);
  assert.deepEqual(errors(answer, 'chat', { keep }), []);
  assert.deepEqual(errors(answer), ['required-spelling']);
  assert.equal(preToolUse('AskUserQuestion', { questions: [{ question: '스크린숏을 새로 추가할까요?' }] }, { prompt: '스크린숏을 추가해 줘' }), null);
});

test('개발 문서에서는 IT 용어 표에 영어 원어로 쓰도록 정한 낱말을 한글 표기로 치환하지 않는다', () => {
  assert.equal(replaced('워크플로우를 수정했습니다.', 'doc'), '워크플로우를 수정했습니다.');
  assert.deepEqual(errors('워크플로우를 수정했습니다.', 'doc'), ['transliteration']);
  const denied = preToolUse('Write', { file_path: 'docs/a.md', content: '워크플로우를 수정했습니다.\n' });
  assert.equal(denied.permissionDecision, 'deny');
  assert.match(denied.permissionDecisionReason, /workflow/);
});

test('일반 독자용 문서에서는 잘못된 외래어 표기를 올바른 한글 표기로 치환한다', () => {
  const notice = '<!-- korean-style: general-reader -->\n워크플로우 화면을 변경했습니다.\n';
  assert.equal(replaced(notice, 'doc'), notice.replace('워크플로우', '워크플로'));
  const out = preToolUse(
    'Edit',
    { file_path: 'docs/notice.md', old_string: '첫 줄입니다.', new_string: '워크플로우 화면을 변경했습니다.' },
    { files: { 'docs/notice.md': '<!-- korean-style: general-reader -->\n첫 줄입니다.\n' } },
  );
  assert.equal(out.updatedInput.new_string, '워크플로 화면을 변경했습니다.');
});

test('소스 파일에서는 주석의 낱말만 치환하고 코드 안의 문자열은 유지한다', () => {
  const code = "const label = '스크린숏';\n// 스크린숏을 저장합니다.\n";
  const want = "const label = '스크린숏';\n// 스크린샷을 저장합니다.\n";
  assert.equal(replaced(code, 'comment', { path: 'src/a.js' }), want);
  assert.equal(preToolUse('Write', { file_path: 'src/a.js', content: code }).updatedInput.content, want);
});

test('PreToolUse hook은 파일을 작성하기 직전에 도구 입력의 낱말을 치환하고 그 내역을 Claude에게 전달하며, 승인 여부는 결정하지 않는다', () => {
  const out = preToolUse('Write', { file_path: 'docs/a.md', content: '# 안내\n\n첨부한 스크린숏을 확인합니다.\n' });
  assert.equal(out.updatedInput.content, '# 안내\n\n첨부한 스크린샷을 확인합니다.\n');
  assert.match(out.updatedInput.file_path, /docs\/a\.md$/);
  assert.match(out.additionalContext, /"스크린숏" → "스크린샷" 1곳/);
  assert.equal(out.permissionDecision, undefined);
});

test('Edit, MultiEdit, Write에서는 새로 작성한 줄의 낱말만 치환하고 기존 줄은 유지한다', () => {
  const file = '# 안내\n\n예전 스크린숏입니다.\n\n둘째 문단입니다.\n';
  const files = { 'docs/a.md': file };
  const edit = preToolUse('Edit', { file_path: 'docs/a.md', old_string: '예전 스크린숏입니다.', new_string: '예전 스크린숏입니다.\n새 스크린숏입니다.' }, { files });
  assert.equal(edit.updatedInput.new_string, '예전 스크린숏입니다.\n새 스크린샷입니다.');
  assert.equal(edit.updatedInput.old_string, '예전 스크린숏입니다.');
  const multi = preToolUse('MultiEdit', {
    file_path: 'docs/a.md',
    edits: [{ old_string: '둘째 문단입니다.', new_string: '둘째 스크린숏입니다.' }, { old_string: '# 안내', new_string: '# 사용 안내' }],
  }, { files });
  assert.deepEqual(multi.updatedInput.edits.map((e) => e.new_string), ['둘째 스크린샷입니다.', '# 사용 안내']);
  const write = preToolUse('Write', { file_path: 'docs/a.md', content: `${file}\n셋째 스크린숏입니다.\n` }, { files });
  assert.equal(write.updatedInput.content, `${file}\n셋째 스크린샷입니다.\n`);
});

test('Edit와 MultiEdit로 코드 블록 안이나 소스 코드의 문자열을 수정하면 그 안의 낱말은 치환하지 않는다', () => {
  const files = { 'docs/a.md': '# 안내\n\n```yaml\nname: 이전 값\n```\n\n첫 문단입니다.\n', 'src/a.js': "const label = '이전 값';\n// 첫 주석입니다.\n" };
  const edit = (path, from, to) => preToolUse('Edit', { file_path: path, old_string: from, new_string: to }, { files });
  assert.equal(edit('docs/a.md', '이전 값', '스크린숏'), null);
  assert.equal(edit('src/a.js', '이전 값', '스크린숏'), null);
  assert.equal(edit('docs/a.md', '첫 문단입니다.', '첫 스크린숏입니다.').updatedInput.new_string, '첫 스크린샷입니다.');
  assert.equal(edit('src/a.js', '첫 주석입니다.', '첫 스크린숏입니다.').updatedInput.new_string, '첫 스크린샷입니다.');
  const multi = preToolUse('MultiEdit', { file_path: 'docs/a.md', edits: [{ old_string: '이전 값', new_string: '스크린숏' }, { old_string: '첫 문단', new_string: '스크린숏 문단' }] }, { files });
  assert.deepEqual(multi.updatedInput.edits.map((e) => e.new_string), ['스크린숏', '스크린샷 문단']);
});

test('Commit 메시지와 PR 설명이 포함된 명령에서도 낱말을 치환한다', () => {
  const commit = preToolUse('Bash', { command: 'git commit -m "docs: 스크린숏 추가" -m "화면 스크린숏을 추가했습니다."', description: 'Commit' });
  assert.equal(commit.updatedInput.command, 'git commit -m "docs: 스크린샷 추가" -m "화면 스크린샷을 추가함."');
  assert.equal(commit.updatedInput.description, 'Commit');
  assert.match(commit.additionalContext, /commit 메시지/);
  const pr = preToolUse('Bash', { command: "gh pr create --title '스크린숏 추가' --body '화면 스크린숏을 추가했습니다.'" });
  assert.equal(pr.updatedInput.command, "gh pr create --title '스크린샷 추가' --body '화면 스크린샷을 추가하였습니다.'");
  assert.equal(preToolUse('Bash', { command: 'ls 스크린숏' }), null);
});

test('사용자에게 보내는 질문과 선택지에 든 낱말도 치환한다', () => {
  const out = preToolUse('AskUserQuestion', {
    questions: [{ question: '스크린숏을 추가할까요?', header: '이미지', options: [{ label: '추가', description: '스크린숏을 README에 추가합니다.' }] }],
  });
  assert.equal(out.updatedInput.questions[0].question, '스크린샷을 추가할까요?');
  assert.equal(out.updatedInput.questions[0].options[0].description, '스크린샷을 README에 추가합니다.');
  assert.equal(out.updatedInput.questions[0].header, '이미지');
});

test('Git의 commit-msg hook은 `#`으로 시작하는 안내 줄을 유지한 채 메시지 파일의 낱말을 치환하고 commit을 통과시킨다', () => {
  const project = scratch();
  const file = join(project, 'message.txt');
  writeFileSync(file, 'docs: 스크린숏 추가\n\n화면 스크린숏을 추가했습니다.\n# 스크린숏 안내 줄입니다.\n');
  const r = run('hooks/commit-msg.mjs', [file], { project });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(file, 'utf-8'), 'docs: 스크린샷 추가\n\n화면 스크린샷을 추가함.\n# 스크린숏 안내 줄입니다.\n');
  assert.match(r.stderr, /"스크린숏" → "스크린샷"/);
});

test('검사기에 `--fix`를 전달하면 파일에서는 낱말을 치환하여 저장하고 표준 입력으로 받은 글은 치환한 결과만 표준 출력으로 내보낸다', () => {
  const project = scratch();
  const file = join(project, 'a.md');
  writeFileSync(file, '화면 스크린숏을 추가했습니다. `스크린숏`은 표기 예입니다.\n');
  const saved = run('check-korean.mjs', ['--file', file, '--fix'], { project });
  assert.equal(saved.status, 0, saved.stdout + saved.stderr);
  assert.equal(readFileSync(file, 'utf-8'), '화면 스크린샷을 추가했습니다. `스크린숏`은 표기 예입니다.\n');
  const piped = run('check-korean.mjs', ['--stdin', '--target', 'doc', '--fix'], { project, input: '화면 스크린숏을 추가했습니다.\n' });
  assert.equal(piped.status, 0, piped.stderr);
  assert.equal(piped.stdout, '화면 스크린샷을 추가했습니다.\n');
});

test('검사기와 hook은 64KB가 넘는 결과도 pipe로 끝까지 출력한다', () => {
  /* 읽는 쪽이 0.5초 뒤에 읽기 시작하게 하여 pipe가 가득 찬 상황을 만듭니다. */
  const project = scratch();
  const text = '화면 스크린숏을 추가했습니다.\n'.repeat(5000);
  const want = text.replaceAll('스크린숏', '스크린샷');
  const pipedTo = (reader, script, args, input) => {
    writeFileSync(join(project, 'input.txt'), input);
    const r = spawnSync('sh', ['-c', `node "$0" "$@" < input.txt 2> error.txt | (${reader})`, join(ROOT, 'scripts', script), ...args], {
      encoding: 'utf-8', cwd: project, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, CLAUDE_PROJECT_DIR: project, KOREAN_STYLE_RULES: RULES_DOC },
    });
    return { stdout: r.stdout, stderr: readFileSync(join(project, 'error.txt'), 'utf-8') };
  };
  const fix = ['--stdin', '--target', 'doc', '--fix'];
  assert.equal(pipedTo('sleep 0.5; cat', 'check-korean.mjs', fix, text).stdout, want);
  const write = JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(project, 'docs/a.md'), content: text } });
  assert.equal(JSON.parse(pipedTo('sleep 0.5; cat', 'hooks/pretooluse.mjs', [], write).stdout).hookSpecificOutput.updatedInput.content, want);
  /* 읽는 쪽이 먼저 종료해도 검사기는 예외를 출력하지 않습니다. */
  assert.doesNotMatch(pipedTo('head -n 1', 'check-korean.mjs', fix, text).stderr, /EPIPE|node:/);
});

test('`auto-replace-rules`를 비우면 치환하지 않고 오류로 보고한다', () => {
  const rules = join(scratch(), 'rules.md');
  writeFileSync(rules, readFileSync(RULES_DOC, 'utf-8').replace(/^auto-replace-rules:.*$/mu, 'auto-replace-rules:'));
  const own = loadRules(rules);
  assert.equal(autoReplace('메세지를 확인합니다.', own, 'doc').text, '메세지를 확인합니다.');
  assert.deepEqual(blockingViolations(checkText('메세지를 확인합니다.', own, 'doc')).map((v) => v.rule), ['loanword-spelling']);
  assert.equal(preToolUse('Write', { file_path: 'docs/a.md', content: '메세지를 확인합니다.\n' }, { rules }).permissionDecision, 'deny');
});

test('치환할 낱말이 없으면 도구 입력을 변경하지 않는다', () => {
  assert.equal(preToolUse('Write', { file_path: 'docs/a.md', content: '첨부한 스크린샷을 확인합니다.\n' }), null);
  assert.equal(preToolUse('Bash', { command: 'git commit -m "docs: 설명 추가"' }), null);
});

test('답변, commit 메시지, PR과 issue에 올리는 글에서는 `고치다`, `바꾸다` 같은 동사를 활용형까지 찾아 실무에서 쓰는 동사로 치환한다', () => {
  /* 셋째 값은 commit 메시지입니다. Commit 메시지에서는 문장 끝도 `~함`으로 변경합니다. */
  for (const [from, want, committed] of [
    ['설정을 고쳤습니다.', '설정을 수정하였습니다.', '설정을 수정함.'], ['설정을 고친 뒤 확인합니다.', '설정을 수정한 뒤 확인합니다.', '설정을 수정한 뒤 확인함.'], ['설정을 고쳐야 합니다.', '설정을 수정해야 합니다.', '설정을 수정해야 함.'],
    ['오류가 고쳐졌습니다.', '오류가 수정되었습니다.', '오류가 수정됨.'], ['설정을 바꾸지 않았습니다.', '설정을 변경하지 않았습니다.', '설정을 변경하지 않았음.'], ['설정을 바꿔 주십시오.', '설정을 변경해 주십시오.', '설정을 변경해 주십시오.'],
    ['설정이 바뀌면 알립니다.', '설정이 변경되면 알립니다.', '설정이 변경되면 알림.'], ['설정이 바뀌었습니다.', '설정이 변경되었습니다.', '설정이 변경됨.'], ['파일을 지울 수 있습니다.', '파일을 삭제할 수 있습니다.', '파일을 삭제할 수 있음.'],
    ['파일을 지웁니다.', '파일을 삭제합니다.', '파일을 삭제함.'], ['책임자를 바꿨습니다.', '책임자를 변경하였습니다.', '책임자를 변경함.'], ['그 밖에 남은 일은 없습니다.', '그 외에 남은 일은 없습니다.', '그 외에 남은 일은 없음.'],
  ]) {
    assert.equal(replaced(from), want);
    assert.equal(replaced(from, 'post'), want);
    assert.equal(replaced(from, 'commit'), committed);
  }
  assert.equal(replaced('설정을 고쳤습니다.', 'doc'), '설정을 고쳤습니다.');
  assert.deepEqual(verbForms('고르다', '선택하다').filter(([form]) => form.startsWith('골')).map(([form, to]) => `${form}=${to}`), ['골라서=선택하여', '골랐=선택했', '골라=선택해', '골랐=선택하였']);
});

test('규칙 문서에 추가한 동사도 활용형까지 찾아 치환한다', () => {
  const own = { ...RULES, workExpressions: new Map([['만들다', '작성하다'], ['알아보다', '확인하다'], ['떠나다', '출발하다'], ['요구하다', '요청하다'], ['고르다', '선택하다']]) };
  for (const [from, want] of [
    ['문서를 만듭니다.', '문서를 작성합니다.'], ['문서를 만드는 중입니다.', '문서를 작성하는 중입니다.'], ['문서를 만든 뒤 알립니다.', '문서를 작성한 뒤 알립니다.'], ['문서를 만들면 알립니다.', '문서를 작성하면 알립니다.'],
    ['원인을 알아봤습니다.', '원인을 확인하였습니다.'], ['원인을 알아봐야 합니다.', '원인을 확인해야 합니다.'], ['버스가 떠났습니다.', '버스가 출발하였습니다.'],
    ['자료를 요구했습니다.', '자료를 요청하였습니다.'], ['방안을 골라 주십시오.', '방안을 선택해 주십시오.'],
  ]) assert.equal(autoReplace(from, own, 'chat').text, want);
});

test('치환한 말의 과거형은 `-하였-`으로, 문장을 잇는 `-아서`는 `-하여`로 쓴다', () => {
  for (const [from, want] of [
    ['설정을 고쳤습니다.', '설정을 수정하였습니다.'], ['설정이 바뀌었으므로 다시 확인합니다.', '설정이 변경되었으므로 다시 확인합니다.'], ['설정을 고쳐서 공유 드립니다.', '설정을 수정하여 공유 드립니다.'],
    ['설정을 고쳐서는 안 됩니다.', '설정을 수정해서는 안 됩니다.'], ['설정을 고쳐 주십시오.', '설정을 수정해 주십시오.'],
    ['설정을 바꾸어 다시 실행합니다.', '설정을 변경하여 다시 실행합니다.'], ['설정을 바꾸어서 실행합니다.', '설정을 변경하여 실행합니다.'],
    ['설정을 바꾸어야 합니다.', '설정을 변경해야 합니다.'], ['설정을 바꾸어 주십시오.', '설정을 변경해 주십시오.'], ['보관 기간은 그대로 두어도 됩니다.', '보관 기간은 유지해도 됩니다.'],
  ]) assert.equal(replaced(from), want);
});

test('치환한 말의 과거형은 문장의 말투에 맞춘다', () => {
  for (const [from, want] of [
    ['설정을 고쳤습니다.', '설정을 수정하였습니다.'], ['설정을 고쳤어요.', '설정을 수정했어요.'], ['설정을 바꿨거든요.', '설정을 변경했거든요.'], ['설정이 바뀌었는데요.', '설정이 변경됐는데요.'], ['보관 기간은 그대로 두었어요.', '보관 기간은 유지했어요.'],
    ['기준이 흐려서 문구를 고쳤습니다.', '기준이 불명확하여 문구를 수정하였습니다.'], ['기준이 흐려서 문구를 고쳤어요.', '기준이 불명확해서 문구를 수정했어요.'], ['문구를 고쳐서 보내세요', '문구를 수정해서 보내세요'],
    ['중요한 문구를 고쳐서 저장했습니다. 확인해 주세요.', '중요한 문구를 수정하여 저장했습니다. 확인해 주세요.'],
  ]) assert.equal(replaced(from), want);
});

test('`흐리다`가 뜻이나 기준을 분명히 알 수 없다는 말이면 `불명확하다`로 치환한다', () => {
  for (const [from, want] of [
    ['`이미 처리한 건`이라는 표현은 누가 처리한 건인지 흐려서 수정이 필요합니다.', '`이미 처리한 건`이라는 표현은 누가 처리한 건인지 불명확하여 수정이 필요합니다.'],
    ['환불 기준이 흐립니다.', '환불 기준이 불명확합니다.'], ['기준이 흐린 조항은 두 개입니다.', '기준이 불명확한 조항은 두 개입니다.'], ['뜻이 흐리면 다시 확인합니다.', '뜻이 불명확하면 다시 확인합니다.'],
    ['무엇을 가리키는지가 흐렸습니다.', '무엇을 가리키는지가 불명확하였습니다.'], ['누가 승인하는지 더 흐려졌습니다.', '누가 승인하는지 더 불명확해졌습니다.'], ['책임 소재를 흐리는 문장입니다.', '책임 소재를 불명확하게 하는 문장입니다.'],
    ['뜻이 흐릿하다는 의견이 있습니다.', '뜻이 불명확하다는 의견이 있습니다.'], ['흐린 기준을 정리합니다.', '불명확한 기준을 정리합니다.'], ['범위를 흐리게 적지 않습니다.', '범위를 불명확하게 적지 않습니다.'],
  ]) {
    assert.equal(replaced(from), want);
    assert.equal(replaced(from, 'doc'), from, '문서는 치환하지 않습니다');
  }
  for (const text of [
    '오늘은 날씨가 흐립니다.', '하늘이 흐려집니다.', '비가 오는지 하늘이 흐립니다.', '배경 이미지를 흐리게 처리합니다.', '화면이 흐리게 보입니다.', '흐린 글자는 대비가 낮습니다.', '초점이 흐려졌습니다.', '말끝을 흐렸습니다.', '먼지 때문에 렌즈가 흐려졌습니다.', '`흐리다`는 표기 예입니다.',
  ]) assert.equal(replaced(text), text);
});

test('해결하지 않은 문제를 알리는 `그대로 두다`는 목적어가 앞 절이나 앞 문장에 있거나 생략되어도 치환하지 않는다', () => {
  /* 이런 문장을 `유지하였습니다`로 치환하면 오류를 해결하지 않았다는 사실이 드러나지 않습니다. */
  for (const text of [
    '관리자 화면의 오류는 이번 작업 범위가 아니어서 그대로 두었습니다.', '오류를 이번에는 그대로 두었습니다.', '이 문제를 해결하지 않고 그대로 두었습니다.', '오류가 있지만 그대로 두었습니다.', '오류는 원인은 찾았지만 그대로 두었습니다.',
    '오류의 원인을 찾지 못해 그대로 두었습니다.', '오류는 같은 이유로 그대로 두었습니다.', 'Bug는 재현되지 않아서 그대로 두었습니다.', '관리자 화면 오류: 그대로 두었습니다.', '| 관리자 화면 오류 | 그대로 두었습니다 |',
    '오류 3건은 그대로 두었습니다.', '오류들은 그대로 두었습니다.', '오류 2건 모두 그대로 두었습니다.', '오류 5건 가운데 두 건은 그대로 두었습니다.', '오류 5건 가운데 3건을 수정하고 나머지 2건은 그대로 두었습니다.',
    '관리자 화면에도 같은 오류가 있습니다. 이번 작업 범위가 아니어서 그대로 두었습니다.', '2. 관리자 화면의 오류\n이번 작업 범위가 아니어서 그대로 두었습니다.',
    '실패한 test 2개는 이번 변경과 관계가 없어 그대로 두었습니다.', '깨진 link는 그대로 두었습니다.', '깨진 내부 link 2개는 이번 작업 범위가 아니어서 그대로 두었습니다.', '실패한 2건은 기존 문제여서 그대로 두었습니다.',
    '오류 5건 가운데 3건은 수정했고 재현되지 않는 2건은 그대로 두었습니다.', '오류가 5건 있습니다. 3건은 수정했고 원인을 찾지 못한 2건은 그대로 두었습니다.',
    '오류 5건 가운데 3건을 수정하고 관리자 화면의 2건은 그대로 두었습니다.', '오류 5건 가운데 3건을 수정하고 다른 2건은 그대로 두었습니다.',
  ]) assert.equal(replaced(text), text);
  /* 문제가 아닌 다른 대상을 변경하지 않았다는 문장은 치환합니다. */
  for (const [from, want] of [
    ['오류를 수정했고 가격은 그대로 두었습니다.', '오류를 수정했고 가격은 유지하였습니다.'], ['오류는 수정했고, 가격은 변경 여부를 정하지 않으셔서 그대로 두었습니다.', '오류는 수정했고, 가격은 변경 여부를 정하지 않으셔서 유지하였습니다.'],
    ['오류 문구는 그대로 두었습니다.', '오류 문구는 유지하였습니다.'], ['오류가 난 설정은 그대로 두었습니다.', '오류가 난 설정은 유지하였습니다.'], ['오류를 일으키는 코드는 그대로 두었습니다.', '오류를 일으키는 코드는 유지하였습니다.'],
    ['오류를 수정했습니다. 보관 기간은 정하지 않으셔서 그대로 두었습니다.', '오류를 수정했습니다. 보관 기간은 정하지 않으셔서 유지하였습니다.'], ['문구 5건 가운데 3건을 수정하고 나머지는 그대로 두었습니다.', '문구 5건 가운데 3건을 수정하고 나머지는 유지하였습니다.'],
    ['| 보관 기간 | 그대로 두었습니다 |', '| 보관 기간 | 유지하였습니다 |'], ['실패한 작업의 기록은 그대로 두었습니다.', '실패한 작업의 기록은 유지하였습니다.'], ['실패한 test를 수정했고 기존 설정은 그대로 두었습니다.', '실패한 test를 수정했고 기존 설정은 유지하였습니다.'],
    ['오류를 수정했고 가격 2건은 그대로 두었습니다.', '오류를 수정했고 가격 2건은 유지하였습니다.'], ['문구 5건 가운데 3건을 수정하고 남은 2건은 그대로 두었습니다.', '문구 5건 가운데 3건을 수정하고 남은 2건은 유지하였습니다.'],
  ]) assert.equal(replaced(from), want);
});

test('`막다`도 앞 절에 적은 목적어를 보고 치환할지 정한다', () => {
  assert.equal(replaced('구멍은 물이 새서 막았습니다.'), '구멍은 물이 새서 막았습니다.');
  assert.equal(replaced('접속은 이용자가 많아서 막았습니다.'), '접속은 이용자가 많아서 차단하였습니다.');
});

test('무엇을 변경하지 않았다는 뜻의 `그대로 두다`는 `유지하다`로 치환한다', () => {
  for (const [from, want] of [
    ['보관 기간은 변경 여부를 정하지 않으셔서 그대로 두었습니다.', '보관 기간은 변경 여부를 정하지 않으셔서 유지하였습니다.'], ['기존 설정을 그대로 두고 새 규칙만 추가합니다.', '기존 설정을 유지하고 새 규칙만 추가합니다.'],
    ['쿠폰은 회수하지 않고 그대로 뒀습니다.', '쿠폰은 회수하지 않고 유지하였습니다.'], ['`main` 설정은 그대로 둡니다.', '`main` 설정은 유지합니다.'], ['이 값은 그대로 두십시오.', '이 값은 유지하십시오.'],
    ['그대로 두었습니다. 변경 여부를 정하지 않으셨기 때문입니다.', '유지하였습니다. 변경 여부를 정하지 않으셨기 때문입니다.'], ['- 그대로 둘 항목은 두 개입니다.', '- 유지할 항목은 두 개입니다.'], ['예약 작업은 그대로 놔뒀습니다.', '예약 작업은 유지하였습니다.'],
  ]) {
    assert.equal(replaced(from), want);
    assert.equal(replaced(from, 'doc'), from, '문서는 치환하지 않습니다');
  }
  /* 오류나 물건에 `유지하다`를 쓰면 어색하고, `원문 그대로`처럼 앞말에 붙은 `그대로`를 삭제하면 뜻이 달라집니다. */
  for (const text of [
    '오류를 그대로 두면 장애로 이어집니다.', '짐은 그대로 두십시오.', '원문 그대로 두었습니다.', '있는 그대로 두십시오.', '받은 그대로 두었습니다.', '버튼 이름은 `저장` 그대로 두었습니다.', '두 방안은 그대로 둘 다 사용합니다.', '금액은 그대로입니다.',
  ]) assert.equal(replaced(text), text);
});

test('시스템이나 작업의 상태를 계속 확인한다는 뜻의 `지켜보다`는 `모니터링하다`로 치환하고 사람이나 상황을 지켜본다는 말은 치환하지 않는다', () => {
  /* 첫 문장은 사용자가 어색하다고 알려 온 표현입니다. */
  for (const [from, want] of [
    ['지켜보는 production 경보 이슈', '모니터링 중인 production 경보 이슈'], ['### 지켜보는 이슈', '### 모니터링 중인 이슈'], ['| 지켜보는 이슈 | 2건 |', '| 모니터링 중인 이슈 | 2건 |'], ['1) 지켜보는 PR', '1) 모니터링 중인 PR'],
    ['제가 지켜보는 alert는 3건입니다.', '제가 모니터링 중인 alert는 3건입니다.'], ['지금 지켜보는 중입니다.', '지금 모니터링하는 중입니다.'], ['CI를 지켜보는 동안 문서를 확인합니다.', 'CI를 모니터링하는 동안 문서를 확인합니다.'],
    ['Prod deploy를 끝까지 지켜보는 script입니다.', 'Prod deploy를 끝까지 모니터링하는 script입니다.'], ['계속 지켜보겠습니다.', '계속 모니터링하겠습니다.'], ['끝날 때까지 지켜보겠습니다.', '끝날 때까지 모니터링하겠습니다.'],
    ['하루 동안 지켜본 결과 오류가 재발하지 않았습니다.', '하루 동안 모니터링한 결과 오류가 재발하지 않았습니다.'], ['Run이 생기는지 지켜보고 있습니다.', 'Run이 생기는지 확인하고 있습니다.'],
    ['PR #46의 check 결과를 지켜보고 있습니다.', 'PR #46의 check 결과를 모니터링하고 있습니다.'], ['`deploy.yml`을 지켜봤습니다.', '`deploy.yml`을 모니터링하였습니다.'],
    ['오류율을 계속 지켜보겠습니다.', '오류율을 계속 모니터링하겠습니다.'], ['거래처 회신을 계속 지켜보겠습니다.', '거래처 회신을 계속 확인하겠습니다.'],
  ]) {
    assert.equal(replaced(from), want);
    assert.equal(replaced(from, 'doc'), from, '문서는 치환하지 않습니다');
  }
  for (const text of ['팀에서는 한 달 더 지켜보기를 원합니다.', '모두가 지켜보는 가운데 발표했습니다.', '아이가 노는 모습을 지켜봤습니다.', '수습 직원을 지켜보고 결정하겠습니다.', '경과를 지켜보겠습니다.', '고객 반응을 계속 지켜보겠습니다.', '협상 상황을 지금 지켜보고 있습니다.', '아이들을 계속 지켜보는 선생님이 있습니다.']) assert.equal(replaced(text), text);
});

test('`모니터링`과 `경보`는 영어로 치환하지 않고 `경보 묶음`은 오류로 보고한다', () => {
  const text = '모니터링 중인 production 경보 이슈가 2건 있습니다. PR #3을 merge해 주십시오.';
  assert.equal(replaced(text), text);
  assert.deepEqual(checkText(text, RULES, 'chat'), []);
  assert.deepEqual(errors('경보 묶음을 확인했습니다.'), ['calque']);
});

test('치환하면 뜻이 달라지는 동사와 다른 낱말의 일부인 동사는 치환하지 않는다', () => {
  for (const text of [
    '책임을 수탁사에게 지우는 조항입니다.', '손해배상책임을 지우는 조항입니다.', '수탁사에 지운 책임이 과중합니다.', '새로 고침 후 다시 확인합니다.', '줄 바꿈 문자를 확인합니다.', '두 변수의 값을 서로 바꿉니다.',
    '달이 바뀌면 사용량이 초기화됩니다.', '고장 난 프린터를 고쳤습니다.', '화면을 지우고 다시 그립니다.', '바꿔서 말하면 비용이 감소합니다.', '지우는 이번 주에 휴가입니다.', '위험을 없앴습니다.', '두 값을 견주었습니다.',
    '문장을 고쳐 쓰십시오.', '이 문장은 다음과 같이 고쳐 읽습니다.', '부품을 바꿔 넣었습니다.', '주소를 바꿔 적었습니다.', '틀린 날짜를 고쳐 적었습니다.', '바꿔 말하면 두 값은 같습니다.', '생각을 바꿨습니다.', '마음이 바뀌면 말씀해 주십시오.', '날짜가 바뀌면 다시 집계합니다.',
    '수정해도 뜻이 바뀌지 않습니다.', '시제가 바뀌었습니다.', '낱말마다 어감이 바뀝니다.',
    '책임을 지우지 않습니다.', '지우개로 표시를 확인합니다.', '바꾸미 상점을 확인합니다.', '구조를 뜯어고쳤습니다.', '`고쳤습니다`는 표기 예입니다.', '사용자가 "고쳐 줘"라고 요청했습니다.',
  ]) assert.equal(replaced(text), text);
});

test('함께 쓴 말에 따라 같은 낱말을 다른 표현으로 치환한다', () => {
  /* 처음 두 문장은 사용자가 어색하다고 알려 온 답변입니다. */
  for (const [from, want] of [
    ['이제 평소에는 이 로그인을 쓰다가 만료가 3일 안으로 다가오거나 Anthropic이 로그인을 거부하면 1년 토큰으로 바꿉니다.', '이제 평소에는 이 로그인을 사용하다가 만료일이 3일 내로 도래하거나 Anthropic이 로그인을 거부하면 1년 토큰으로 교체합니다.'],
    ['그만큼 Claude Code 계정 사용량이 늘어납니다.', '그만큼 Claude Code 계정 사용량이 증가합니다.'],
    ['새 규칙은 달러로 쓴 금액을 막습니다.', '새 규칙은 달러로 쓴 금액을 차단합니다.'],
    ['만료된 인증서를 바꿨습니다.', '만료된 인증서를 교체하였습니다.'], ['설정을 바꿨습니다.', '설정을 변경하였습니다.'], ['쿠키를 바꿨습니다.', '쿠키를 변경하였습니다.'],
    ['토큰을 저장하는 방식으로 바꿉니다.', '토큰을 저장하는 방식으로 변경합니다.'],
    ['재발을 막기 위해 확인 항목을 추가합니다.', '재발을 방지하기 위해 확인 항목을 추가합니다.'], ['무단 접속을 막기 위해 비밀번호를 바꿉니다.', '무단 접속을 차단하기 위해 비밀번호를 변경합니다.'],
    ['같은 오류가 다시 발생하지 않도록 막습니다.', '같은 오류가 다시 발생하지 않도록 합니다.'], ['이번 편집으로 새로 발생한 오류만 막습니다.', '이번 편집으로 새로 발생한 오류만 차단합니다.'],
    ['파일이 삭제되는 것을 막습니다.', '파일이 삭제되는 것을 방지합니다.'], ['같은 작업을 반복하는 일을 막습니다.', '같은 작업을 반복하는 일을 방지합니다.'], ['파일을 내보내는 것을 막습니다.', '파일을 내보내는 것을 차단합니다.'],
    ['요청이 막혔습니다.', '요청이 차단되었습니다.'], ['보관 기간이 30일에서 90일로 늘어났습니다.', '보관 기간이 30일에서 90일로 연장되었습니다.'], ['적용 범위가 늘었습니다.', '적용 범위가 확대되었습니다.'],
    ['응답 시간이 줄었습니다.', '응답 시간이 단축되었습니다.'], ['비용이 줄어듭니다.', '비용이 감소합니다.'], ['비용이 줄지 않습니다.', '비용이 감소하지 않습니다.'], ['비용이 줄지는 않았습니다.', '비용이 감소하지는 않았습니다.'], ['사용량이 늘지 않도록 조정합니다.', '사용량이 증가하지 않도록 조정합니다.'], ['마감일이 다가왔습니다.', '마감일이 임박하였습니다.'], ['10분 안에 답변합니다.', '10분 내에 답변합니다.'],
  ]) {
    assert.equal(replaced(from), want);
    assert.equal(replaced(from, 'commit').includes('바꿉니다'), false);
    assert.equal(replaced(from, 'doc'), from, '문서는 치환하지 않습니다');
  }
});

test('대신 쓸 말을 정해 둔 낱말과 비유 표현은 답변, commit 메시지, PR과 issue에 올리는 글에서 치환하고 문서에서는 치환하지 않는다', () => {
  for (const [from, want] of [
    ['안내 문구를 손보았습니다.', '안내 문구를 수정하였습니다.'], ['승인 절차를 손봤습니다.', '승인 절차를 수정하였습니다.'], ['같은 실수가 되풀이됩니다.', '같은 실수가 반복됩니다.'], ['이런 까닭으로 일정을 연기합니다.', '이런 이유로 일정을 연기합니다.'], ['업무에 보탬이 됩니다.', '업무에 도움이 됩니다.'],
    ['구조를 도해했습니다.', '구조를 그림으로 설명하였습니다.'], ['같은 잣대로 심사합니다.', '같은 기준으로 심사합니다.'], ['물음을 정리합니다.', '질문을 정리합니다.'], ['궁극적인 목표를 정합니다.', '최종 목표를 정합니다.'],
    ['계약서를 들여다봅니다.', '계약서를 확인합니다.'], ['원인을 깊이 들여다보겠습니다.', '원인을 자세히 확인하겠습니다.'], ['담당자에게 여쭤보겠습니다.', '담당자에게 문의하겠습니다.'],
    ['비용 증가의 주범은 장비입니다.', '비용 증가의 원인은 장비입니다.'], ['이 변화는 회복 신호로 읽힙니다.', '이 변화는 회복 신호로 해석됩니다.'], ['서비스가 잘 굴러갑니다.', '서비스가 잘 운영됩니다.'], ['일정이 굴러가지 않습니다.', '일정이 진행되지 않습니다.'],
    ['추측에 기댄 결론입니다.', '추측에 의존한 결론입니다.'], ['주장을 떠받치는 근거입니다.', '주장을 뒷받침하는 근거입니다.'], ['응답 시간이 흔들립니다.', '응답 시간이 변동합니다.'], ['오류율이 튀었습니다.', '오류율이 급증하였습니다.'], ['오류율이 크게 튀었습니다.', '오류율이 크게 증가하였습니다.'],
    ['두 안의 차이가 선명합니다.', '두 안의 차이가 분명합니다.'], ['두 회의를 하나로 묶었습니다.', '두 회의를 하나로 통합하였습니다.'], ['불필요한 코드를 걷어냈습니다.', '불필요한 코드를 삭제하였습니다.'], ['신규 고객을 데려왔습니다.', '신규 고객을 유치하였습니다.'],
    ['이 순서로 가겠습니다.', '이 순서로 진행하겠습니다.'], ['설정 파일이 만들어집니다.', '설정 파일이 생성됩니다.'],
  ]) {
    assert.equal(replaced(from), want);
    assert.equal(replaced(from, 'post'), want);
    assert.equal(replaced(from, 'doc'), from, '문서는 치환하지 않습니다');
  }
  /* Commit 메시지에서는 낱말을 치환한 뒤 문장 끝을 `~함`으로 변경합니다. */
  for (const [from, want] of [
    ['승인 절차를 손봤습니다.', '승인 절차를 수정함.'], ['같은 실수가 되풀이됩니다.', '같은 실수가 반복됨.'], ['비용 증가의 주범은 장비입니다.', '비용 증가의 원인은 장비임.'], ['오류율이 튀었습니다.', '오류율이 급증함.'],
  ]) assert.equal(replaced(from, 'commit'), want);
});

test('비유 표현과 글자가 같아도 글자 그대로의 뜻이나 다른 뜻으로 쓴 낱말은 치환하지 않는다', () => {
  for (const text of [
    '현미경을 들여다보았습니다.', '비가 온 까닭에 행사를 연기합니다.', '이중 잣대라는 지적이 있습니다.', '물음표를 삭제합니다.', '값어치를 하는 장비입니다.', '이 책은 쉽게 읽힙니다.', '공이 굴러갑니다.', '벽에 기댄 사다리입니다.', '화면이 흔들립니다.',
    '공이 튀었습니다.', '화면이 선명합니다.', '케이블 두 개를 하나로 묶었습니다.', '머리를 뒤로 모아 하나로 묶었습니다.', '이불을 걷어냈습니다.', '아이를 데려왔습니다.', '법이 만들어졌습니다.', '이 길로 갑니다.', '지붕을 손보았습니다.', '머리를 손보았습니다.', '의자를 손보았습니다.',
    '음식을 천천히 곱씹었습니다.', '온 길을 되짚어 돌아갑니다.', '아이가 다음 걸음을 내디뎠습니다.', '얼음을 녹였습니다.', '책상을 받치는 다리입니다.',
    /* `시장 지형을 바꾸다`는 비유 표현이지만 `변경하다`로 치환하면 어색하므로 `work-expression-exempt`에 `지형`을 적었습니다. */
    '새 제품이 시장 지형을 바꿨습니다.',
    /* `궁극적으로`는 삭제해야 하는 상투적인 표현입니다. 다른 말로 치환하면 `cliche` 규칙이 찾지 못합니다. */
    '궁극적으로 비용이 감소합니다.',
  ]) assert.equal(replaced(text), text);
});

test('답변, commit 메시지, PR과 issue에 올리는 글에서는 `그 가운데`를 `그중`으로, `두 답변`을 `두 가지 답변`으로, 여러 개 중에서 정한다는 뜻의 `고르다`를 `선택하다`로 치환하고 문서에서는 치환하지 않는다', () => {
  for (const [from, want] of [
    /* 첫 문장은 사용자가 어색하다고 알려 온 문장이며, 수정하기 전 README에 있었습니다. */
    ['그 가운데에는 두 답변을 비교한 Claude Sonnet 5.6이 이 도구가 없는 프로젝트의 답변을 고른 요청도 있습니다.', '그중에는 두 가지 답변을 비교한 Claude Sonnet 5.6이 이 도구가 없는 프로젝트의 답변을 선택한 요청도 있습니다.'],
    ['요청 4건이 실패하였고 그 가운데 1건은 원인을 확인하지 못하였습니다.', '요청 4건이 실패하였고 그중 1건은 원인을 확인하지 못하였습니다.'], ['그 가운데에도 만료된 항목이 있습니다.', '그중에도 만료된 항목이 있습니다.'], ['그 가운데서 하나를 골라 주십시오.', '그중에서 하나를 선택해 주십시오.'],
    ['두 답변의 차이를 설명합니다.', '두 가지 답변의 차이를 설명합니다.'], ['판정 model은 설치 후 답변을 골랐습니다.', '판정 model은 설치 후 답변을 선택하였습니다.'], ['사용자가 고른 option을 저장합니다.', '사용자가 선택한 option을 저장합니다.'], ['고객들이 가장 많이 고른 제품입니다.', '고객들이 가장 많이 선택한 제품입니다.'], ['A안과 B안 중 하나를 고르시면 됩니다.', 'A안과 B안 중 하나를 선택하시면 됩니다.'],
    ['색을 고르지 않으면 기본값을 적용합니다.', '색을 선택하지 않으면 기본값을 적용합니다.'], ['해결 방법은 상황에 따라 고르면 됩니다.', '해결 방법은 상황에 따라 선택하면 됩니다.'], ['고를 수 있는 압축 방식은 두 가지입니다.', '선택할 수 있는 압축 방식은 두 가지입니다.'], ['어느 방식을 고를지 정합니다.', '어느 방식을 선택할지 정합니다.'],
    ['Model이 고른 답변을 표시합니다.', 'Model이 선택한 답변을 표시합니다.'], ['사용자가 고르지 않은 option은 제외합니다.', '사용자가 선택하지 않은 option은 제외합니다.'],
  ]) {
    assert.equal(replaced(from), want);
    assert.equal(replaced(from, 'post'), want);
    assert.equal(replaced(from, 'doc'), from, '문서는 치환하지 않습니다');
  }
  assert.equal(replaced('두 답변을 비교하여 하나를 골랐습니다.', 'commit'), '두 가지 답변을 비교하여 하나를 선택함.');
});

test('위치를 뜻하는 `그 가운데`, 일정하다는 뜻과 땅을 다듬는다는 뜻의 `고르다`, 관용구 `숨을 고르다`, 글자만 같은 다른 낱말은 치환하지 않는다', () => {
  for (const text of [
    '원을 그리고 그 가운데에 점을 찍습니다.', '화면을 셋으로 나누고 그 가운데 칸에 표를 넣습니다.', '그 가운데를 지나는 선을 긋습니다.', '오류 5건 가운데 3건을 수정하였습니다.', '두 답변자의 의견이 다릅니다.', '질문에 모두 답변하였습니다.',
    '업무를 고르게 나눕니다.', '지역별 응답률이 고르지 않습니다.', '모든 지점에서 고른 품질을 유지합니다.', '분포가 고른 편입니다.', '숨을 골랐습니다.', '숨을 고를 수 있습니다.', '땅을 고르는 작업입니다.', '밭을 고른 뒤 씨를 뿌립니다.', '오류 줄만 골라내는 도구입니다.', '고르곤졸라 피자입니다.', '상처에서 고름이 나옵니다.',
    /* `Model이 고른 답변`은 치환하지만 `Model이 고른 성능`은 일정하다는 뜻이므로 치환하지 않습니다. */
    'Model이 고른 성능을 보입니다.', '지원자들이 고른 점수를 받았습니다.', '회사가 고르지 못한 실적을 보였습니다.', '땅을 고를 때 사용합니다.', '마당을 고르고 잔디를 심습니다.',
    '그 가운데 있는 버튼을 누릅니다.', '그 가운데쯤에 표시합니다.',
    /* `고를 수`는 `경고를 수정합니다`에도 들어 있습니다. */
    '경고를 수정합니다.', '보고를 수신합니다.',
  ]) assert.equal(replaced(text), text);
});

test('함께 쓴 말이 규칙에 없거나 다른 뜻으로 쓴 낱말은 치환하지 않는다', () => {
  for (const text of [
    '글을 쓰다가 저장했습니다.', '모자를 쓰고 나갑니다.', '토큰 쓰기 권한이 필요합니다.', '확인한 방법을 써 주십시오.', '이 기능은 사용자가 쓴 글을 저장합니다.',
    '건물 안으로 이동합니다.', '상자 안에 있습니다.', '3일 안팎이 걸립니다.', '세션 만료가 확인됐습니다.', '행사가 다가옵니다.',
    '막다른 길입니다.', '행사가 막을 내렸습니다.', '귀를 막았습니다.', '회의를 막 시작했습니다.', '작업이 막혔습니다.', '이미지가 늘어나 보입니다.', '설명을 길게 늘어놓지 않습니다.',
    '`돼`는 `되어`가 줄어든 말입니다.', '늘 하던 대로 진행합니다.', '항목을 한 줄 추가했습니다.', '확인해 주십시오.', '확인해 줄 수 있습니다.', '언제까지 확인해 줄지 정하지 않았습니다.', '`work-expression-exempt`에 적은 낱말이므로 생각을 막지 않습니다.', '덧붙인 말이 줄었습니다.', '날짜 중간에서 줄이 바뀝니다.', '부품을 바꿔 넣었습니다.',
  ]) assert.equal(replaced(text), text);
});

test('`work-expression-contexts`에는 목적어, 주어, 앞말, 뒷말을 적을 수 있고 여러 항목이 맞으면 조건을 적은 항목 가운데 먼저 적은 항목을 적용한다', () => {
  const own = parseRuleBlock([
    'message-replace-rules: work-expression',
    'work-expressions: 열다=시작하다',
    'work-expression-contexts: 회의|간담회>을 열다=개최하다, 창문>을 열다=, 지점>이 열리다=개설되다',
    'work-expression-contexts: #차>모임=회의, 초안<검토=시안, 닫다=종료하다, 회의>을 열다=소집하다',
    /* 조건이 없는 항목은 적은 순서와 관계없이 마지막에 적용합니다. 받침이 없는 말 뒤의 조사는 `를`과 `가`로 적어도 됩니다. */
    'work-expression-contexts: 대화>를 닫다=, 계좌>를 닫다=해지하다, 상가>가 닫히다=폐쇄되다, 줄 안>에서=, 에서=에서는',
    /* `*`은 앞에 적은 항목에 없는 목적어를 모두 뜻합니다. */
    'work-expression-contexts: 정원>을 돌보다=관리하다, *>을 돌보다=, 매일>돌보다=점검하다, *>을 돌보는=, 매일>돌보는=점검 중인',
    'work-expression-exempt: 마음',
  ].join('\n'));
  for (const [from, want] of [
    ['회의를 열었습니다.', '회의를 개최했습니다.'], ['회의를 오늘 오후에 열었습니다.', '회의를 오늘 오후에 개최했습니다.'], ['창문을 열었습니다.', '창문을 열었습니다.'], ['행사를 열었습니다.', '행사를 시작했습니다.'],
    ['부산 지점이 열렸습니다.', '부산 지점이 개설됐습니다.'], ['3차 모임에서 정합니다.', '3차 회의에서 정합니다.'], ['첫 모임에서 정합니다.', '첫 모임에서 정합니다.'],
    ['초안 검토를 마쳤습니다.', '시안 검토를 마쳤습니다.'], ['초안 작성을 마쳤습니다.', '초안 작성을 마쳤습니다.'], ['접수를 닫았습니다.', '접수를 종료했습니다.'], ['대화를 닫았습니다.', '대화를 닫았습니다.'], ['계좌를 닫았습니다.', '계좌를 해지했습니다.'], ['상가가 닫혔습니다.', '상가가 폐쇄됐습니다.'], ['마음을 닫았습니다.', '마음을 닫았습니다.'],
    ['회의를 준비하고 행사를 열었습니다.', '회의를 준비하고 행사를 시작했습니다.'],
    ['정원을 매일 돌봅니다.', '정원을 매일 관리합니다.'], ['환자를 매일 돌봅니다.', '환자를 매일 돌봅니다.'], ['매일 돌봅니다.', '매일 점검합니다.'], ['매일 돌보는 장비입니다.', '매일 점검 중인 장비입니다.'], ['환자를 매일 돌보는 간호사입니다.', '환자를 매일 돌보는 간호사입니다.'],
  ]) assert.equal(autoReplace(from, own, 'chat').text, want);
});

test('`work-expression-contexts`에는 어절의 끝 글자, 문장 첫머리, 여러 어절로 된 동사, 형용사를 적을 수 있다', () => {
  const own = parseRuleBlock([
    'message-replace-rules: work-expression',
    'work-expression-contexts: 계획|-는지>이 어렴풋하다=막연하다(형용사), ^|-은|-는>손을 대다=수정하다',
    'work-expression-exempt: 비상 신호음',
    'work-expression-contexts: 신호음=알림음',
  ].join('\n'));
  for (const [from, want] of [
    ['계획이 어렴풋합니다.', '계획이 막연합니다.'], ['무엇을 하는지 어렴풋합니다.', '무엇을 하는지 막연합니다.'], ['무엇을 하는지가 아직 어렴풋해서 다시 묻습니다.', '무엇을 하는지가 아직 막연하여 다시 묻습니다.'], ['불빛이 어렴풋합니다.', '불빛이 어렴풋합니다.'],
    ['설정은 손을 댔습니다.', '설정은 수정했습니다.'], ['손을 댔습니다.', '수정했습니다.'], ['- 손을 댈 항목입니다.', '- 수정할 항목입니다.'], ['설정에 손을 댔습니다.', '설정에 손을 댔습니다.'],
    ['신호음을 확인합니다.', '알림음을 확인합니다.'], ['비상 신호음을 확인합니다.', '비상 신호음을 확인합니다.'],
  ]) assert.equal(autoReplace(from, own, 'chat').text, want);
  assert.deepEqual(autoReplace('계획이 어렴풋합니다.', own, 'chat').changes, [{ from: '어렴풋하다', to: '막연하다', count: 1 }]);
});

test('어간에 받침이 있는 동사의 `-는다`를 `-ㄴ다`로 치환한다', () => {
  /* `막는다는`을 `차단하는다는`으로 잘못 치환한 적이 있습니다. */
  for (const [from, want] of [
    ['Hook이 접속을 막는다는 뜻입니다.', 'Hook이 접속을 차단한다는 뜻입니다.'], ['접속을 막는다고 적혀 있습니다.', '접속을 차단한다고 적혀 있습니다.'], ['접속을 막는답니다.', '접속을 차단한답니다.'],
    ['접속을 막는지 확인합니다.', '접속을 차단하는지 확인합니다.'], ['접속을 막는 규칙입니다.', '접속을 차단하는 규칙입니다.'], ['접속을 막느냐는 질문입니다.', '접속을 차단하느냐는 질문입니다.'], ['접속을 막으라고 요청했습니다.', '접속을 차단하라고 요청했습니다.'],
    ['사용량이 늘어난다고 합니다.', '사용량이 증가한다고 합니다.'],
  ]) assert.equal(replaced(from), want);
  const own = { ...RULES, workExpressions: new Map([['찾다', '확인하다']]), workExpressionContexts: new Map() };
  assert.equal(autoReplace('원인을 찾는다는 계획입니다.', own, 'chat').text, '원인을 확인한다는 계획입니다.');
});

test('기본 규칙의 `work-expressions`에는 어간이 한 글자인 동사를 적지 않는다', () => {
  /* 0.9.0까지의 검사기는 `줄다=감소하다`를 읽으면 `확인해 주십시오`를 `확인해 감소하십시오`로 치환합니다. 규칙 문서는 팀이 공유하지만 검사기는 설치한 사람마다 버전이 다를 수 있습니다. 그래서 이런 동사는 0.9.0까지의 검사기가 읽지 않는 `work-expression-contexts`에 적습니다. */
  assert.deepEqual([...RULES.workExpressions.keys()].filter((verb) => /^[가-힣]다$/u.test(verb)), []);
});

test('치환한 낱말을 알릴 때는 실제로 치환한 횟수를 낱말마다 합쳐 한 번만 적는다', () => {
  const messages = ['fix: 설정을 고침', '설정을 고쳤습니다.\n명령에 없는 줄에서도 고쳤습니다.'];
  const { command, changes } = replacedCommand('git commit -m "fix: 설정을 고침" -m "설정을 고쳤습니다."', messages, RULES);
  assert.equal(command, 'git commit -m "fix: 설정을 수정" -m "설정을 수정함."');
  assert.equal(describeChanges(changes, 'commit 메시지').match(/"고치다" → "수정하다" 2곳/g)?.length, 1);
  assert.match(describeChanges(changes, 'commit 메시지'), /"했습니다" → "함" 1곳/);
});

test('Commit 메시지를 변경해도 명령의 따옴표와 줄은 달라지지 않는다', () => {
  /* 제목과 본문을 한 줄로 합쳐 본문이 따옴표 밖으로 나간 적이 있습니다. 그대로 실행하면 본문이 shell 명령으로 실행됩니다. */
  for (const [from, want] of [
    ['작업을 완료하였습니다.', '작업을 완료함.'], ['작업을 진행함.', '작업을 진행함.'], ['작업 진행 상황을 표시했습니다.', '작업 진행 상황을 표시함.'],
  ]) {
    const message = `fix: 설정 변경\n\n${from}\n설정 값을 확인했습니다.`;
    assert.equal(replacedCommand(`git commit -m "${message}"`, [message], RULES).command, `git commit -m "fix: 설정 변경\n\n${want}\n설정 값을 확인함."`);
  }
  /* 치환한 글의 줄 수가 달라지면 명령을 변경하지 않습니다. */
  const split = { ...RULES, bannedTransliteration: new Map([['커밋', 'com\nmit']]) };
  const command = 'git commit -m "커밋 메시지 검사\n\n설정 값을 확인함."';
  assert.notEqual(autoReplace('커밋 메시지 검사', split, 'commit').text, '커밋 메시지 검사');
  assert.deepEqual(replacedCommand(command, ['커밋 메시지 검사\n\n설정 값을 확인함.'], split), { command, changes: [] });
});

test('답변에 쓴 IT 용어의 한글 음차는 영어 원어로 치환하고 문장 첫머리에서는 첫 글자를 대문자로 쓴다', () => {
  assert.equal(replaced('서버를 재시작하고 커밋했습니다.'), 'Server를 재시작하고 commit했습니다.');
  assert.equal(replaced('요금은 서버리스가 더 높습니다. 캐시는 그대로입니다.'), '요금은 serverless가 더 높습니다. Cache는 그대로입니다.');
  assert.equal(replaced('API서버와 워크플로우를 확인했습니다.'), 'API server와 workflow를 확인했습니다.');
  assert.equal(replaced('설정은 `서버.conf`에 있습니다.'), '설정은 `서버.conf`에 있습니다.');
  assert.equal(replaced('나머지 파일은 블로그에 있습니다.'), '나머지 파일은 블로그에 있습니다.');
});

test('개발을 다루지 않는 답변에서는 일상에서도 쓰는 외래어를 치환하지 않는다', () => {
  for (const text of ['전기차 모델 3종을 비교했습니다.', '여행 상품의 옵션을 정리했습니다.', '행사 세션은 네 개입니다.']) assert.equal(replaced(text), text);
  assert.equal(replaced('모델 이름은 `config.json`에 있습니다.'), 'Model 이름은 `config.json`에 있습니다.');
  assert.equal(replaced('Commit한 뒤 테스트를 실행했습니다.'), 'Commit한 뒤 test를 실행했습니다.');
});

test('사용자가 복사해 쓸 글을 담은 코드 블록이나 업무 문서 파일 이름만 있는 답변은 개발 글로 보지 않는다', () => {
  /* 전 직원에게 보낼 글을 `text` 코드 블록에 담은 답변에서 `테스트`를 `test`로 잘못 치환한 적이 있습니다. */
  const notice = '메신저에 올릴 글입니다.\n\n```text\n결제 오류를 해결했습니다. 앞으로 업데이트 전에 결제 테스트를 진행합니다.\n```\n\n테스트 일정은 확인 중입니다.';
  assert.ok(replaced(notice).includes('테스트 일정은'), '사용자가 복사해 쓸 글을 담은 답변입니다');
  const office = '`견적서_v2.xlsx`에서 문구를 수정했습니다. 다음 주에 테스트 구매를 진행합니다.';
  assert.ok(replaced(office).includes('테스트 구매'), '업무 문서 파일 이름이 있는 답변입니다');
  assert.ok(replaced('`src/pay.js`를 수정했습니다. 테스트를 실행합니다.').includes('Test를 실행합니다'), '소스 파일 이름이 있는 답변입니다');
});

test('글을 다듬거나 번역해 달라는 요청과 일반 독자용 글을 써 달라는 요청에서는 용어와 동사를 치환하지 않고 정해진 표기만 치환한다', () => {
  const text = '서버 점검 동안 비밀번호를 바꿀 수 없습니다. 스크린숏을 확인해 주십시오.';
  for (const request of ['이 문장을 다듬어 줘', '이 메일을 자연스럽게 고쳐 줘', '점검 공지를 써 줘', '아래 글을 번역해 줘']) {
    assert.equal(replaced(text, 'chat', { request }), text.replace('스크린숏', '스크린샷'), request);
  }
  assert.equal(replaced(text, 'chat', { request: '서버 상태를 알려 줘' }), 'Server 점검 동안 비밀번호를 변경할 수 없습니다. 스크린샷을 확인해 주십시오.');
});

test('글을 다듬어 달라는 요청에 답할 때도 Claude가 수정한 결과를 알리는 문장의 동사는 치환한다', () => {
  const report = '`이미 처리한 건`을 `지난주에 처리한 건`으로 고쳤습니다. 가격 문구는 정하지 않으셔서 그대로 두었습니다.';
  const fixed = '`이미 처리한 건`을 `지난주에 처리한 건`으로 수정하였습니다. 가격 문구는 정하지 않으셔서 유지하였습니다.';
  assert.equal(replaced(report, 'chat', { request: '이 문구가 어색해. 자연스럽게 고쳐 줘' }), fixed);
  /* 일반 독자가 읽을 글에는 `사무실을 옮겼습니다`처럼 과거형으로 끝나는 문장이 많습니다. 그래서 인용한 표현이 앞에 있는 문장만 작업 보고로 봅니다. */
  assert.equal(replaced(report, 'chat', { request: '점검 공지를 확인해 줘' }), fixed.replace('유지하였습니다', '그대로 두었습니다'));

  const request = '이 문장을 다듬어 줘';
  for (const text of [
    '비밀번호를 바꿀 수 없습니다.', '> 접수 방법을 바꿨습니다.', '```text\n접수 방법을 바꿨습니다.\n```', '접수 방법을 바꿨으므로 다시 신청해 주십시오.',
  ]) assert.equal(replaced(text, 'chat', { request }), text);
  /* 사용자가 쓴 말이 다듬은 글에 다시 나오면 사용자의 글로 봅니다. */
  assert.equal(replaced('접수 방법을 바꿨습니다.', 'chat', { request: '`접수 방법을 바꿨습니다`를 자연스럽게 고쳐 줘' }), '접수 방법을 바꿨습니다.');
});

test('답변의 합니다체 문장에서는 과거형 `했`과 `됐`을 `하였`과 `되었`으로 치환한다', () => {
  /* 사용자는 `그대로 두었습니다`를 `유지하였습니다`로 치환한 결과를 보고, Claude가 직접 쓴 `유지했습니다`도 `유지하였습니다`로 통일하라고 요청했습니다. */
  for (const [from, want] of [
    ['가격은 유지했습니다.', '가격은 유지하였습니다.'], ['작업이 완료됐습니다.', '작업이 완료되었습니다.'], ['언제 변경했습니까?', '언제 변경하였습니까?'],
    ['문구 3건을 수정했고 가격은 변경하지 못했습니다.', '문구 3건을 수정하였고 가격은 변경하지 못하였습니다.'], ['접수를 확인했으면 답해 주십시오.', '접수를 확인하였으면 답해 주십시오.'],
    ['안내문을 수정했지만 배송 문구는 누락됐습니다(안내문 2쪽).', '안내문을 수정하였지만 배송 문구는 누락되었습니다(안내문 2쪽).'],
    ['규칙 문서를 삭제했으므로\n이 안내는 표시되지 않습니다.', '규칙 문서를 삭제하였으므로\n이 안내는 표시되지 않습니다.'], ['**설정을 수정했습니다.** 확인해 주십시오.', '**설정을 수정하였습니다.** 확인해 주십시오.'],
    ['저장소에 커밋했습니다.', '저장소에 commit하였습니다.'], ['`가격`을 확인했습니다.', '`가격`을 확인하였습니다.'], ['문구를 고쳤고 가격도 확인했습니다.', '문구를 수정하였고 가격도 확인하였습니다.'],
  ]) assert.equal(answered(from), want);
  assert.equal(autoReplace('설정을 수정했습니다.', RULES, 'post').text, '설정을 수정하였습니다.');
  assert.equal(autoReplace('설정을 수정했습니다.', RULES, 'commit').text, '설정을 수정함.', 'commit 메시지에서는 과거형을 풀어 쓰지 않고 `~함`으로 변경합니다');
  const out = preToolUse('AskUserQuestion', { questions: [{ question: '가격은 유지했습니다. 이대로 보낼까요?' }] });
  assert.equal(out.updatedInput.questions[0].question, '가격은 유지하였습니다. 이대로 보낼까요?');
});

test('할 일을 알리는 문장에 시점 없이 쓴 `향후`와 `앞으로`는 답변, commit 메시지, PR과 issue에 올리는 글에서 삭제하고 문서에서는 삭제하지 않는다', () => {
  for (const [from, want] of [
    ['향후 개선할 예정입니다.', '개선할 예정입니다.'], ['앞으로 지점을 더 열 계획입니다.', '지점을 더 열 계획입니다.'], ['보고서는 향후 자동으로 작성하겠습니다.', '보고서는 자동으로 작성하겠습니다.'], ['향후 5개 지점을 추가할 예정입니다.', '5개 지점을 추가할 예정입니다.'],
    /* `향후`를 삭제해 문장 첫머리로 온 영어 용어는 첫 글자를 대문자로 씁니다. */
    ['향후 서버를 교체할 예정입니다.', 'Server를 교체할 예정입니다.'], ['향후, server를 교체할 예정입니다.', 'Server를 교체할 예정입니다.'],
  ]) {
    assert.equal(replaced(from), want);
    assert.equal(replaced(from, 'post'), want);
    assert.equal(replaced(from, 'doc'), from, '문서는 치환하지 않습니다');
  }
  assert.equal(replaced('향후 삭제할 예정입니다.', 'commit'), '삭제할 예정임.');
  /* 명사를 꾸미거나, 기간을 밝히거나, 지금과 비교하거나, 받는 사람과 방향을 나타내는 말은 삭제하면 뜻이 달라집니다. */
  for (const text of [
    '향후 일정을 공유합니다.', '앞으로의 일정을 공유합니다.', '앞으로 할 일을 공유합니다.', '향후 3개월 동안 지점을 추가할 예정입니다.', '앞으로 두 번 더 점검합니다.', '향후 발생하는 오류는 담당자가 처리할 예정입니다.', '향후 번역할 문서는 담당자가 정할 예정입니다.', '향후 삭제한 파일은 복구할 예정입니다.',
    '현재는 지점이 두 곳이며 향후 다섯 곳으로 확대할 예정입니다.', '고객 앞으로 발송할 예정입니다.', '앞으로는 신청서를 받지 않습니다.', '`향후`는 삭제할 예정입니다.',
  ]) assert.equal(replaced(text), text);
});

test('해요체와 해라체 문장, 인용한 말, 파일에 쓴 과거형은 치환하지 않는다', () => {
  for (const text of [
    '가격은 유지했어요.', '가격은 유지했죠.', '가격은 유지했다.', '문제가 아니다. 가격은 유지했다.', '가격은 확인했으니까 보내', '가격은 확인했는데요, 답해 주십시오.', '예전에는 지원했었습니다.', '그동안 감사했습니다.', '예약을 다시 확인해야 했습니다.', '담당자에게 알려야만 했습니다.',
    '`유지했습니다`는 표기 예입니다.', '담당자는 "완료했습니다"라고 답변합니다.', '- 가격을 확인했음\n- 결과를 공유합니다.', '| 확인했음 | 공유합니다 |', '```js\nlog("확인했습니다.");\n```',
  ]) assert.equal(answered(text), text);
  assert.equal(autoReplace('설정을 수정했습니다.', RULES, 'doc').text, '설정을 수정했습니다.');
  assert.equal(preToolUse('Write', { file_path: 'docs/a.md', content: '설정을 수정했습니다.\n' }), null);
});

test('글을 다듬어 달라는 요청에 답할 때는 인용한 표현이 앞에 있는 문장의 과거형만 치환한다', () => {
  const request = '이 메일을 자연스럽게 고쳐 줘';
  assert.equal(answered('`지난달`을 `11월`로 변경했습니다.', { request }), '`지난달`을 `11월`로 변경하였습니다.');
  /* 다듬은 글에는 `진행했습니다`처럼 끝나는 문장이 많습니다. 일부만 치환하면 사용자가 보낼 글에 두 표기가 섞입니다. */
  for (const text of ['지난주에 회의를 진행했습니다.', '> `안건`을 논의했습니다.']) assert.equal(answered(text, { request }), text);
});

test('과거형 표에서 대신 쓸 말을 비운 항목은 치환하지 않고 `message-replace-rules`에서 규칙을 빼면 모두 치환하지 않는다', () => {
  const own = ['past-tense-forms: 했=하였, 말했=', 'message-replace-rules: past-tense'];
  const text = '담당자가 말했습니다. 일정을 확인했습니다.';
  assert.equal(autoReplace(text, parseRuleBlock(own.join('\n'))).text, '담당자가 말했습니다. 일정을 확인하였습니다.');
  assert.equal(autoReplace(text, parseRuleBlock(own[0])).text, text);
  assert.equal(autoReplace(text, parseRuleBlock(own[1])).text, text, '표가 없는 규칙에서는 치환하지 않습니다');
});

test('`past-tense`를 사용하지 않으면 치환한 말의 과거형도 `-했-`으로 써서 Claude가 쓴 과거형과 맞춘다', () => {
  const off = { ...RULES, messageReplaceRules: RULES.messageReplaceRules.filter((rule) => rule !== 'past-tense') };
  for (const [from, want] of [
    ['문구를 고쳤습니다. 가격은 유지했습니다.', '문구를 수정했습니다. 가격은 유지했습니다.'], ['설정이 바뀌었습니다.', '설정이 변경됐습니다.'], ['보관 기간은 그대로 두었습니다.', '보관 기간은 유지했습니다.'],
    ['기준이 흐려졌습니다.', '기준이 불명확해졌습니다.'], ['설정을 고쳐서 공유 드립니다.', '설정을 수정하여 공유 드립니다.'],
  ]) assert.equal(autoReplace(from, off).text, want);
  assert.equal(autoReplace('`이전 문구`를 고쳤습니다.', off, 'chat', { request: '이 문구를 다듬어 줘' }).text, '`이전 문구`를 수정했습니다.');
});

test('계획과 auto mode의 질문에서는 hook이 도구 입력을 변경하지 않는다', () => {
  assert.equal(preToolUse('ExitPlanMode', { plan: '설정을 고친 뒤 서버를 재시작합니다.' }), null);
  assert.equal(preToolUse('ExitPlanMode', { plan: '스크린숏을 추가합니다.' }).permissionDecision, 'deny');
  const question = { questions: [{ question: '서버를 재시작할까요?' }] };
  assert.equal(preToolUse('AskUserQuestion', question, { mode: 'auto' }), null);
  assert.equal(preToolUse('AskUserQuestion', question).updatedInput.questions[0].question, 'Server를 재시작할까요?');
});
