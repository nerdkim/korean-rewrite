/* Hook과 검사기가 규칙 문서를 고르는 방식을 확인하는 test입니다. 규칙 문서를 따로 둔 하위 프로젝트와 프로젝트 밖에 설치한 script의 경우를 다룹니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { shellWritePaths } from '../scripts/hooks/pretooluse.mjs';
import { nestedProject, rulesDocPath } from '../scripts/lib/paths.mjs';
import { hookCommand } from '../scripts/lib/setup.mjs';
import { REVIEWER_PROMPT, TERMS_UNCHECKED_MARK, collectPieces, reviewInput } from '../scripts/lib/review.mjs';
import { checksTermSpelling, loadRules, projectRulesResolver } from '../scripts/lib/rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULTS = readFileSync(join(ROOT, 'docs', 'rules.md'), 'utf-8');

/* `KOREAN_STYLE_RULES`가 있으면 하위 프로젝트의 규칙 문서를 찾지 않습니다. 이 파일의 test는 이 환경 변수가 없다고 보고 씁니다. */
delete process.env.KOREAN_STYLE_RULES;

/* 기본 규칙에서 IT 용어 표 세 개를 비우고 `notes/` 아래 파일을 검사하지 않게 한 규칙 문서입니다. 하위 프로젝트에 둡니다. */
const NESTED_RULES = DEFAULTS
  .split('\n')
  .filter((line) => !/^(?:banned-transliteration|ambiguous-transliteration|banned-translation):/.test(line))
  .map((line) => (line.startsWith('skip-globs:') ? `${line}\nskip-globs: notes/**` : line))
  .join('\n');

/* IT 용어 표가 있는 규칙에서만 오류가 발생하는 글과 어느 규칙에서나 오류가 발생하는 글입니다. */
const TERM_TEXT = '# 안내\n\n서버를 재시작했습니다.\n';
const PASSIVE_TEXT = '# 안내\n\n결과가 보여집니다.\n';

/* 임시 directory에 session 프로젝트를 만들고 그 아래 `sub`에 규칙 문서를 따로 둔 하위 프로젝트를 만듭니다. Session 프로젝트에는 `topRules`를 규칙 문서로 둡니다. 기본값은 기본 규칙이고 null을 넘기면 session 프로젝트에 규칙 문서를 두지 않습니다. */
function layout(topRules = DEFAULTS) {
  const project = mkdtempSync(join(tmpdir(), 'korean-style-nested-'));
  const files = { 'sub/.korean-style/rules.md': NESTED_RULES, 'docs/.keep': '', 'notes/.keep': '', 'sub/docs/.keep': '', 'sub/notes/.keep': '' };
  if (topRules !== null) files['.korean-style/rules.md'] = topRules;
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(project, rel)), { recursive: true });
    writeFileSync(join(project, rel), text);
  }
  return project;
}

/* `KOREAN_STYLE_RULES`를 뺀 환경 변수입니다. */
function envFor(project) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: project };
  delete env.KOREAN_STYLE_RULES;
  return env;
}

/* `project`를 session 프로젝트로 두고 PreToolUse hook에 Write 호출을 넘깁니다. Transcript가 없고 프로젝트에 skill도 없으므로 hook은 skill을 요구하지 않습니다. */
function writeWith(project, rel, content, hook = join(ROOT, 'scripts', 'hooks', 'pretooluse.mjs')) {
  const r = spawnSync('node', [hook], {
    input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: join(project, rel), content } }),
    encoding: 'utf-8',
    env: envFor(project),
  });
  assert.equal(r.status, 0, `Hook은 언제나 종료 코드 0으로 끝나야 합니다. 이번 종료 코드는 ${r.status}입니다.`);
  const out = r.stdout.trim();
  return out.length === 0 ? null : JSON.parse(out);
}

const decisionOf = (out) => out?.hookSpecificOutput?.permissionDecision ?? null;

/* 검사기 CLI를 `cwd`에서 실행합니다. */
function cli(project, cwd, args) {
  return spawnSync('node', [join(ROOT, 'scripts', 'check-korean.mjs'), ...args], { cwd, env: envFor(project), encoding: 'utf-8' });
}

test('하위 프로젝트의 규칙 문서는 session 프로젝트 root directory 바로 아래 directory까지만 올라가며 찾는다', () => {
  const project = layout();
  const sub = join(project, 'sub');
  assert.deepEqual(nestedProject(join(sub, 'docs'), project), { root: sub, doc: join(sub, '.korean-style', 'rules.md') });
  assert.deepEqual(nestedProject(sub, project), { root: sub, doc: join(sub, '.korean-style', 'rules.md') });
  assert.equal(nestedProject(join(project, 'docs'), project), null, 'Session 프로젝트 자신의 규칙 문서는 하위 프로젝트의 규칙 문서가 아닙니다');
  assert.equal(nestedProject(project, project), null);
  assert.equal(nestedProject(join(sub, 'docs'), sub), null, '하위 프로젝트를 session 프로젝트로 열면 그 규칙 문서는 session 프로젝트의 규칙 문서입니다');
  assert.equal(nestedProject(tmpdir(), project), null, '프로젝트 밖 directory');
});

test('`rules.md` 없이 기본 규칙만 설치한 하위 프로젝트의 파일은 그 기본 규칙으로 검사하고, `rules.md`를 만들면 그 문서로 검사한다', () => {
  const project = layout(NESTED_RULES);
  const sub = join(project, 'app');
  const defaults = join(sub, '.korean-style', 'docs', 'defaults.md');
  mkdirSync(join(sub, 'docs'), { recursive: true });
  assert.equal(nestedProject(join(sub, 'docs'), project), null, '이 도구를 설치하지 않은 directory입니다');
  mkdirSync(dirname(defaults), { recursive: true });
  writeFileSync(defaults, DEFAULTS);
  assert.deepEqual(nestedProject(join(sub, 'docs'), project), { root: sub, doc: defaults });
  assert.equal(writeWith(project, 'docs/a.md', TERM_TEXT), null, 'Session 프로젝트의 규칙 문서는 IT 용어 표가 비어 있습니다');
  assert.equal(decisionOf(writeWith(project, 'app/docs/a.md', TERM_TEXT)), 'deny');
  writeFileSync(join(sub, '.korean-style', 'rules.md'), NESTED_RULES);
  assert.equal(writeWith(project, 'app/docs/a.md', TERM_TEXT), null);
});

test('새로 clone해 아직 이 도구를 설치하지 않은 하위 프로젝트의 파일도 기본 규칙으로 검사한다', () => {
  const project = layout(NESTED_RULES);
  const sub = join(project, 'app');
  mkdirSync(join(sub, '.claude'), { recursive: true });
  const settings = join(sub, '.claude', 'settings.json');
  writeFileSync(settings, JSON.stringify({ hooks: {} }));
  assert.equal(nestedProject(join(sub, 'docs'), project), null, '이 도구의 hook이 없는 directory입니다');
  assert.equal(writeWith(project, 'app/docs/a.md', TERM_TEXT), null);
  writeFileSync(settings, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: hookCommand('stop') }] }] } }));
  assert.deepEqual(nestedProject(join(sub, 'docs'), project), { root: sub, doc: join(ROOT, 'docs', 'rules.md') });
  assert.equal(decisionOf(writeWith(project, 'app/docs/a.md', TERM_TEXT)), 'deny');
});

test('프로젝트에 규칙 문서가 없으면 함께 설치한 기본 규칙을 읽는다', () => {
  const project = mkdtempSync(join(tmpdir(), 'korean-style-nested-'));
  const defaults = join(project, '.korean-style', 'docs', 'defaults.md');
  mkdirSync(dirname(defaults), { recursive: true });
  writeFileSync(defaults, DEFAULTS);
  assert.equal(rulesDocPath(project), defaults);
  writeFileSync(join(project, '.korean-style', 'rules.md'), NESTED_RULES);
  assert.equal(rulesDocPath(project), join(project, '.korean-style', 'rules.md'));
});

test('`KOREAN_STYLE_RULES`로 규칙 문서를 정하면 하위 프로젝트의 규칙 문서를 찾지 않는다', () => {
  const project = layout();
  process.env.KOREAN_STYLE_RULES = join(ROOT, 'docs', 'rules.md');
  try {
    assert.equal(nestedProject(join(project, 'sub', 'docs'), project), null);
  } finally {
    delete process.env.KOREAN_STYLE_RULES;
  }
});

test('하위 프로젝트의 파일에는 그 프로젝트의 규칙과 root directory를 쓰고 같은 규칙 문서는 한 번만 읽는다', () => {
  const project = layout();
  const rules = loadRules(join(project, '.korean-style', 'rules.md'));
  const rulesFor = projectRulesResolver(project, rules);
  const top = rulesFor(join(project, 'docs', 'a.md'));
  assert.equal(top.root, project);
  assert.equal(top.rules, rules);
  const nested = rulesFor(join(project, 'sub', 'docs', 'a.md'));
  assert.equal(nested.root, join(project, 'sub'));
  assert.equal(nested.rules.source, join(project, 'sub', '.korean-style', 'rules.md'));
  assert.equal(rulesFor(join(project, 'sub', 'notes', 'b.md')).rules, nested.rules);
  assert.ok(checksTermSpelling(rules));
  assert.ok(!checksTermSpelling(nested.rules), 'IT 용어 표 세 개를 모두 비운 규칙입니다');
});

test('PreToolUse hook은 하위 프로젝트의 파일을 그 프로젝트의 규칙으로 검사한다', () => {
  const project = layout();
  const top = writeWith(project, 'docs/a.md', TERM_TEXT);
  assert.equal(decisionOf(top), 'deny', 'Session 프로젝트의 파일은 IT 용어 표가 있는 규칙으로 검사합니다');
  assert.match(top.hookSpecificOutput.permissionDecisionReason, /"서버"/);
  assert.equal(writeWith(project, 'sub/docs/a.md', TERM_TEXT), null, '하위 프로젝트의 규칙 문서는 IT 용어 표가 비어 있으므로 hook이 음차를 차단하지 않습니다');
  const nested = writeWith(project, 'sub/docs/a.md', PASSIVE_TEXT);
  assert.equal(decisionOf(nested), 'deny', '하위 프로젝트의 규칙 문서에 남은 규칙은 그대로 적용합니다');
  assert.match(nested.hookSpecificOutput.permissionDecisionReason, /double-passive/);
  assert.match(nested.hookSpecificOutput.permissionDecisionReason, /sub\/docs\/a\.md/);
});

test('PreToolUse hook은 하위 프로젝트의 규칙 문서에 적힌 경로 pattern을 그 프로젝트의 root directory를 기준으로 맞춰 본다', () => {
  const project = layout();
  assert.equal(decisionOf(writeWith(project, 'notes/a.md', PASSIVE_TEXT)), 'deny', 'Session 프로젝트의 규칙은 `notes/`를 건너뛰지 않습니다');
  assert.equal(writeWith(project, 'sub/notes/a.md', PASSIVE_TEXT), null, '하위 프로젝트의 `notes/**`는 하위 프로젝트의 `notes/`를 가리킵니다');
});

test('Shell 명령으로 쓰는 파일도 하위 프로젝트의 규칙 문서에 적힌 경로 pattern으로 검사 대상인지 정한다', () => {
  const project = layout();
  const rules = loadRules(join(project, '.korean-style', 'rules.md'));
  assert.deepEqual(shellWritePaths('echo 안내 > notes/a.md', rules, project, project), ['notes/a.md']);
  assert.deepEqual(shellWritePaths('echo 안내 > sub/notes/a.md', rules, project, project), []);
  assert.deepEqual(shellWritePaths('echo 안내 > notes/a.md', rules, project, join(project, 'sub')), [], '하위 프로젝트에서 실행한 명령의 상대 경로');
  assert.deepEqual(shellWritePaths('echo 안내 > sub/docs/a.md', rules, project, project), ['sub/docs/a.md']);
});

test('프로젝트 밖에 설치한 hook은 프로젝트에 규칙 문서가 없으면 script와 함께 설치한 규칙 문서로 검사한다', () => {
  const home = mkdtempSync(join(tmpdir(), 'korean-style-home-'));
  cpSync(join(ROOT, 'scripts'), join(home, '.korean-style', 'scripts'), { recursive: true });
  writeFileSync(join(home, '.korean-style', 'rules.md'), DEFAULTS);
  const project = layout(null);
  const hook = join(home, '.korean-style', 'scripts', 'hooks', 'pretooluse.mjs');
  const top = writeWith(project, 'docs/a.md', TERM_TEXT, hook);
  assert.equal(decisionOf(top), 'deny', 'Session 프로젝트의 파일은 script와 함께 설치한 규칙 문서로 검사합니다');
  assert.ok(top.hookSpecificOutput.permissionDecisionReason.includes(join(home, '.korean-style', 'rules.md')));
  assert.equal(writeWith(project, 'sub/docs/a.md', TERM_TEXT, hook), null, '하위 프로젝트의 파일은 그 프로젝트의 규칙 문서로 검사합니다');

  const rules = spawnSync('node', [join(home, '.korean-style', 'scripts', 'check-korean.mjs'), '--rules'], { cwd: project, env: envFor(project), encoding: 'utf-8' });
  assert.equal(rules.status, 0, rules.stderr);
  assert.ok(rules.stdout.includes(`규칙을 읽은 곳: ${join(home, '.korean-style', 'rules.md')}`), rules.stdout);
});

test('이 도구의 repository에서 실행한 script는 규칙 문서가 없는 프로젝트에서 `docs/rules.md`를 찾는다', () => {
  const bare = mkdtempSync(join(tmpdir(), 'korean-style-bare-'));
  assert.equal(rulesDocPath(bare), join(bare, 'docs', 'rules.md'));
  const project = layout();
  assert.equal(rulesDocPath(project), join(project, '.korean-style', 'rules.md'));
});

test('검토 hook은 하위 프로젝트의 규칙으로 뺄 파일을 정하고 IT 용어 표를 비운 규칙을 적용한 글에는 표시를 붙인다', () => {
  const project = layout();
  const written = { 'docs/a.md': TERM_TEXT, 'sub/docs/a.md': TERM_TEXT, 'sub/notes/a.md': TERM_TEXT };
  const entries = Object.entries(written).flatMap(([rel, content], i) => {
    writeFileSync(join(project, rel), content);
    return [
      { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: `w${i}`, name: 'Write', input: { file_path: join(project, rel), content } }] } },
      { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `w${i}`, content: 'ok' }] } },
    ];
  });
  const rules = loadRules(join(project, '.korean-style', 'rules.md'));
  const { pieces } = collectPieces(entries, { projectRoot: project, rules, answer: null });
  assert.deepEqual(pieces, [
    { label: 'docs/a.md', lines: ['1: # 안내', '3: 서버를 재시작했습니다.'] },
    { label: 'sub/docs/a.md', lines: ['1: # 안내', '3: 서버를 재시작했습니다.'], termsUnchecked: true },
  ]);
  assert.equal(
    reviewInput(pieces),
    `[docs/a.md]\n1: # 안내\n3: 서버를 재시작했습니다.\n\n[sub/docs/a.md: ${TERMS_UNCHECKED_MARK}]\n1: # 안내\n3: 서버를 재시작했습니다.`,
  );
  assert.ok(REVIEWER_PROMPT.includes(`[이름: ${TERMS_UNCHECKED_MARK}]`), '검토 지시가 표시의 뜻을 설명해야 합니다');
});

test('검토 hook은 session 프로젝트의 IT 용어 표가 모두 비어 있으면 답변과 commit 메시지에도 표시를 붙인다', () => {
  const project = layout(NESTED_RULES);
  const entries = [
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: "git commit -m '서버 설정을 고쳤습니다.'" } }] } },
    { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'b1', content: 'ok' }] } },
  ];
  const rules = { ...loadRules(join(project, '.korean-style', 'rules.md')), reviewerAnswerMinHangul: 1 };
  const { pieces } = collectPieces(entries, { projectRoot: project, rules, answer: '서버를 재시작했습니다.' });
  assert.deepEqual(pieces, [
    { label: 'commit 메시지', lines: ['서버 설정을 고쳤습니다.'], termsUnchecked: true },
    { label: '답변', lines: ['서버를 재시작했습니다.'], termsUnchecked: true },
  ]);
});

test('검사기 CLI는 파일을 그 파일이 속한 프로젝트의 규칙으로 검사하고 글은 현재 directory가 속한 프로젝트의 규칙으로 검사한다', () => {
  const project = layout();
  writeFileSync(join(project, 'docs', 'a.md'), TERM_TEXT);
  writeFileSync(join(project, 'sub', 'docs', 'a.md'), TERM_TEXT);

  const top = cli(project, project, ['--file', 'docs/a.md']);
  assert.equal(top.status, 1, top.stdout);
  assert.match(top.stdout, /"서버"/);
  const nested = cli(project, project, ['--file', 'sub/docs/a.md']);
  assert.equal(nested.status, 0, nested.stdout);
  assert.match(nested.stdout, /통과: sub\/docs\/a\.md \(doc\)/);

  assert.equal(cli(project, project, ['--text', '서버를 재시작했습니다.', '--target', 'doc']).status, 1);
  assert.equal(cli(project, join(project, 'sub', 'docs'), ['--text', '서버를 재시작했습니다.', '--target', 'doc']).status, 0);

  const all = cli(project, project, ['--all']);
  assert.equal(all.status, 1, all.stdout);
  assert.match(all.stdout, /\(docs\/a\.md \(doc\)\)/);
  assert.doesNotMatch(all.stdout, /sub\/docs\/a\.md/, '하위 프로젝트의 파일은 그 프로젝트의 규칙으로 통과합니다');
});

test('검사기 CLI의 `--explain`은 현재 directory가 속한 프로젝트의 규칙 문서에서 설명을 찾는다', () => {
  const project = layout();
  const top = cli(project, project, ['--explain', 'transliteration']);
  assert.equal(top.status, 0, top.stderr);
  assert.match(top.stdout, /^\.korean-style\/rules\.md:\d+: /m);
  const nested = cli(project, join(project, 'sub', 'docs'), ['--explain', 'transliteration']);
  assert.equal(nested.status, 0, nested.stderr);
  assert.match(nested.stdout, /^sub\/\.korean-style\/rules\.md:\d+: /m);
  assert.doesNotMatch(nested.stdout, /^\.korean-style\/rules\.md:/m, '하위 프로젝트에서는 session 프로젝트의 규칙 문서를 읽지 않습니다');
});
