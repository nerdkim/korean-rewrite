/* 코드에서 뽑을 수 있는 목록이 README와 문서에 빠짐없이 적혀 있는지 확인합니다. 설명 문장이 맞는지는 확인하지 못합니다. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { RULE_KEYS, loadRules } from '../scripts/lib/rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf-8');

const temporary = [];
after(() => temporary.forEach((path) => rmSync(path, { recursive: true, force: true })));

/* 제목 바로 아래 표의 첫 칸에서 백틱으로 감싼 이름을 모두 모읍니다. */
function tableNames(doc, heading) {
  const lines = doc.split('\n');
  const start = lines.indexOf(heading);
  assert.notEqual(start, -1, `${heading} 제목이 없습니다`);
  const names = [];
  let inTable = false;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('#')) break;
    if (!line.startsWith('|')) {
      if (inTable) break;
      continue;
    }
    inTable = true;
    for (const m of (line.split('|')[1] ?? '').matchAll(/`([^`]+)`/g)) names.push(m[1]);
  }
  assert.ok(names.length > 0, `${heading} 아래에 표가 없습니다`);
  return names;
}

/* Directory 아래의 파일을 `/`로 나눈 상대 경로로 모두 모읍니다. */
function filesUnder(dir, prefix = '') {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(dir, rel) : [rel];
  });
}

const missingFrom = (items, known) => [...new Set(items)].filter((item) => !known.has(item)).sort();

test('규칙 문서의 키 설명 표는 검사기가 읽는 키를 모두 설명하고 읽지 않는 키는 설명하지 않는다', () => {
  const described = tableNames(read('docs/rules.md'), '## 키 설명');
  assert.deepEqual(missingFrom(RULE_KEYS, new Set(described)), [], 'docs/rules.md의 키 설명 표에 이 키를 추가해야 합니다');
  assert.deepEqual(missingFrom(described, new Set(RULE_KEYS)), [], '검사기가 읽지 않는 키를 docs/rules.md의 키 설명 표에서 지워야 합니다');
});

test('규칙 블록의 키 하나에 같은 항목을 두 번 적지 않는다', () => {
  /* 같은 항목을 두 번 적으면 뒤에 적은 값만 적용됩니다. */
  const block = /```korean-style-rules\n([\s\S]*?)\n```/.exec(read('docs/rules.md'))[1];
  const seen = new Set();
  const repeated = [];
  for (const [, key, values] of block.matchAll(/^([a-z0-9-]+):(.*)$/gm)) {
    for (const value of values.split(',').map((item) => item.trim()).filter(Boolean)) {
      const name = `${key}: ${value.split('=')[0].trim()}`;
      if (seen.has(name)) repeated.push(name);
      seen.add(name);
    }
  }
  assert.ok(seen.size > 1000, '규칙 블록에서 항목을 읽지 못했습니다');
  assert.deepEqual(repeated, []);
});

test('규칙 이름 표는 검사기가 보고하는 규칙을 모두 설명하고 없는 규칙은 설명하지 않는다', () => {
  const code = filesUnder(join(ROOT, 'scripts', 'lib'))
    .filter((rel) => rel.endsWith('.mjs'))
    .map((rel) => read(`scripts/lib/${rel}`))
    .join('\n');
  const rules = loadRules(join(ROOT, 'docs', 'rules.md'));
  /* 위반을 만드는 `rule: '이름'`과 규칙 블록의 `advisory-rules`, `review-rules`, `chat-advisory-rules`에 적은 규칙 이름을 모읍니다. */
  const reported = [
    ...[...code.matchAll(/\brule:\s*'([a-z][a-z0-9-]*)'/g)].map((m) => m[1]),
    ...rules.advisoryRules,
    ...rules.reviewRules,
    ...rules.chatAdvisoryRules,
  ];
  const described = tableNames(read('docs/rules.md'), '## 보고에 나오는 규칙 이름');
  assert.deepEqual(missingFrom(reported, new Set(described)), [], 'docs/rules.md의 규칙 이름 표에 이 규칙을 추가해야 합니다');
  const unknown = described.filter((name) => !code.includes(`'${name}'`));
  assert.deepEqual(unknown, [], '검사기 코드에 없는 규칙을 docs/rules.md의 규칙 이름 표에서 지워야 합니다');
});

test('설치 option 표는 설치 script의 option을 모두 설명하고 없는 option은 설명하지 않는다', () => {
  const r = spawnSync('node', [join(ROOT, 'scripts', 'install.mjs'), '--help'], { encoding: 'utf-8' });
  assert.equal(r.status, 0, r.stderr);
  const offered = new Set([...r.stdout.matchAll(/--[a-z][a-z-]*/g)].map((m) => m[0]));
  /* `--self-check`는 gate가 실행하는 자체 검사 option이므로 설치 option 표에 넣지 않습니다. */
  offered.delete('--self-check');
  const described = tableNames(read('docs/usage.md'), '### 설치 option').map((cell) => cell.split(' ')[0]);
  assert.deepEqual(missingFrom([...offered], new Set(described)), [], 'docs/usage.md의 설치 option 표에 이 option을 추가해야 합니다');
  assert.deepEqual(missingFrom(described, offered), [], '설치 script에 없는 option을 docs/usage.md의 설치 option 표에서 지워야 합니다');
});

test('설치되는 파일 표는 설치 script가 만드는 파일을 모두 설명하고 만들지 않는 경로는 설명하지 않는다', () => {
  const target = mkdtempSync(join(tmpdir(), 'korean-style-docs-'));
  temporary.push(target);
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: target }).status, 0);
  const env = { ...process.env, CLAUDE_PROJECT_DIR: ROOT };
  delete env.KOREAN_STYLE_RULES;
  const r = spawnSync('node', [join(ROOT, 'scripts', 'install.mjs'), '--target', target], { encoding: 'utf-8', cwd: ROOT, env });
  assert.equal(r.status, 0, r.stderr);

  const installed = filesUnder(target).filter((rel) => !rel.startsWith('.git/'));
  if (existsSync(join(target, '.git', 'hooks', 'commit-msg'))) installed.push('.git/hooks/commit-msg');
  const rows = tableNames(read('docs/usage.md'), '### 설치되는 파일');
  const covers = (row, rel) => (row.endsWith('/') ? rel.startsWith(row) : rel === row);
  const uncovered = installed.filter((rel) => !rows.some((row) => covers(row, rel))).sort();
  assert.deepEqual(uncovered, [], 'docs/usage.md의 설치되는 파일 표에 이 파일을 추가해야 합니다');
  const unused = rows.filter((row) => !installed.some((rel) => covers(row, rel)));
  assert.deepEqual(unused, [], '설치 script가 만들지 않는 경로를 docs/usage.md의 설치되는 파일 표에서 지워야 합니다');
});

test('평가 입력 파일마다 docs/examples.md에 설명이 있다', () => {
  const doc = read('docs/examples.md');
  const inputs = readdirSync(join(ROOT, 'test', 'fixtures', 'eval')).filter((name) => name.endsWith('.json'));
  const missing = inputs.filter((name) => !doc.includes(`\`${name}\``)).sort();
  assert.deepEqual(missing, [], 'docs/examples.md의 평가 입력 목록에 이 파일을 추가해야 합니다');
});

test('Hook script마다 docs/how-it-works.md에 설명이 있다', () => {
  const doc = read('docs/how-it-works.md');
  const hooks = readdirSync(join(ROOT, 'scripts', 'hooks')).filter((name) => name.endsWith('.mjs'));
  const missing = hooks.filter((name) => !doc.includes(name)).sort();
  assert.deepEqual(missing, [], 'docs/how-it-works.md에 이 hook script의 설명을 추가해야 합니다');
});

test('package.json의 npm 명령마다 README나 docs/의 문서에 설명이 있다', () => {
  const docs = ['README.md', ...readdirSync(join(ROOT, 'docs')).filter((name) => name.endsWith('.md')).map((name) => `docs/${name}`)]
    .map(read)
    .join('\n');
  const { scripts } = JSON.parse(read('package.json'));
  /* 이 repository의 npm 명령 가운데 `npm test`만 `run` 없이 실행할 수 있습니다. */
  const mentioned = (name) => new RegExp(`npm ${name === 'test' ? '(run )?' : 'run '}${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(docs);
  const missing = Object.keys(scripts).filter((name) => !mentioned(name)).sort();
  assert.deepEqual(missing, [], 'README나 docs/의 문서에 이 npm 명령의 설명을 추가해야 합니다');
});
