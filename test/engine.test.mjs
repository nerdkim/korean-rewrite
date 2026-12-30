/* 검사기 코드 test입니다. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { canonicalRegister, loadRules, parseRuleBlock, RULE_FENCE, REGISTER_BANNED_ENDINGS, withRegister } from '../scripts/lib/rules.mjs';
import { checkText, checkToolCall, formatViolations, toolFieldTexts } from '../scripts/lib/check.mjs';
import { koreanCommentsOf, commentSyntaxOf, onlyComments } from '../scripts/lib/comments.mjs';
import { sentencesOf, unitsOf, wordCount, onlyFenced, stripCode } from '../scripts/lib/text.mjs';
import { globToRegExp, targetForPath } from '../scripts/lib/targets.mjs';

const rulesOf = (lines) => parseRuleBlock(lines.join('\n'));
const names = (violations) => violations.map((v) => v.rule);

/* ---------------------------------------------------------------------------  회귀 test입니다. 실제로 있었던 결함을 재현합니다. */

test('규칙 문서를 못 읽어도 금지 문자 규칙은 남는다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  const dir = mkdtempSync(join(tmpdir(), 'korean-style-'));
  const missing = loadRules(join(dir, '없는파일.md'));
  assert.equal(missing.source, null, '못 읽었다는 사실이 드러나야 합니다');
  assert.ok(missing.reason.length > 0, '왜 못 읽었는지 적혀야 합니다');
  assert.ok(missing.bannedChar.length > 0, '금지 문자 규칙은 남아야 합니다');
  const found = checkText('이것은 — 저것입니다. 항목 A·B 이며 완료했습니다 ✅', missing, 'chat');
  assert.ok(found.length >= 3, `금지 문자 위반이 세 건 이상 나와야 하는데 ${found.length}건입니다`);
  assert.ok(formatViolations(found, missing).includes(missing.reason), '보고에 규칙 문서를 못 읽었다는 경고가 있어야 합니다');
});

test('규칙 블록이 없는 문서를 읽어도 금지 문자 규칙은 남는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'korean-style-'));
  const path = join(dir, 'rules.md');
  writeFileSync(path, '# 규칙\n\n블록이 없습니다.\n', 'utf-8');
  const r = loadRules(path);
  assert.equal(r.source, null);
  assert.ok(r.bannedChar.length > 0);
});

test('이중피동은 활용형까지 걸린다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  const r = rulesOf(['double-passive: 보여=보이, 되어=되']);
  for (const bad of ['보여지다', '보여진 값', '보여져서', '보여졌다', '보여집니다', '보여짐', '보여질']) {
    assert.ok(checkText(`결과가 화면에 ${bad}.`, r, 'doc').length > 0, `이중피동으로 걸려야 합니다: ${bad}`);
  }
  /* 어간 뒤에 `지다`의 활용형이 오지 않으면 이중피동이 아닙니다. */
  for (const good of ['보여 주십시오', '보여 줍니다', '되어 있습니다', '되어야 합니다']) {
    assert.equal(checkText(`결과를 ${good}.`, r, 'doc').length, 0, `통과해야 합니다: ${good}`);
  }
});

test('백틱으로 감싼 항목 사이의 쉼표는 절을 잇는 쉼표로 보지 않는다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  const r = rulesOf(['max-comma-per-sentence: 2', 'enumeration-word-max: 3']);
  const quoted = '`~적`은 `인`, `으로`, `이다`, `성` 가운데 하나가 따라옵니다.';
  assert.equal(checkText(quoted, r, 'doc').length, 0, '백틱으로 감싼 항목을 나열한 문장은 통과해야 합니다');
  const clauses = '오늘 배포를 마쳤고, 남은 것은 보고 하나이며, 확인이 필요하고, 일정은 내일입니다.';
  assert.deepEqual(names(checkText(clauses, r, 'doc')), ['comma-per-sentence'], '절을 잇는 쉼표는 걸려야 합니다');
});

test('줄바꿈이 CRLF인 규칙 문서도 읽는다', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'korean-style-')), 'rules.md');
  writeFileSync(path, ['# 규칙', '', '```' + RULE_FENCE, 'register: 해요체', 'banned-address: 당신', '```', ''].join('\r\n'));
  const r = loadRules(path);
  assert.equal(r.source, path);
  assert.equal(r.register, '해요체');
  assert.deepEqual(names(checkText('당신이 확인했어요.', r, 'chat')), ['banned-address']);
});

test('나열 항목의 어절 상한은 규칙 문서의 값을 따른다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  const three = '상태 넷을 따라갑니다. 평문, 따옴표 안, 한 줄 주석, 여러 줄 주석입니다.';
  const tight = rulesOf(['max-comma-per-sentence: 2', 'enumeration-word-max: 2']);
  const loose = rulesOf(['max-comma-per-sentence: 2', 'enumeration-word-max: 3']);
  assert.ok(checkText(three, tight, 'doc').length > 0, '상한 2에서는 걸립니다');
  assert.equal(checkText(three, loose, 'doc').length, 0, '상한 3에서는 통과합니다');
});

test('명령형과 ~해 주십시오 같은 요청형을 구분한다', () => {
  /* `~해 주십시오`는 `주다`가 붙은 요청이고 한국어에서 표준적인 존대 표현입니다. */
  const r = rulesOf(['imperative-endings: 하십시오, 하시오, 해라', 'imperative-exempt: 안녕하세요']);
  assert.deepEqual(names(checkText('결과를 확인하십시오.', r, 'chat')), ['imperative-to-human']);
  assert.equal(checkText('값을 입력해 주십시오.', r, 'chat').length, 0);
  /* 문서 안의 명령형은 나중에 읽을 agent에게 주는 지시이므로 허용합니다. */
  assert.equal(checkText('작업 전 이 절을 참조하십시오.', r, 'doc').length, 0);
});

test('같은 어미를 말투 위반과 명령형으로 두 번 보고하지 않는다', () => {
  /* 합니다체에서 `확인하세요`는 말투도 틀리고 명령형이기도 합니다. */
  const r = rulesOf(['register: 합니다체', 'imperative-endings: 하세요, 하십시오']);
  const got = names(checkText('값을 확인하세요.', r, 'chat'));
  assert.equal(got.length, 1, `한 건이어야 하는데 ${JSON.stringify(got)}입니다`);
  assert.equal(got[0], 'wrong-register');
});

/* ---------------------------------------------------------------------------  말투와 주석  --------------------------------------------------------------------------- */

test('말투를 고르면 금지 어미가 따라 바뀐다', () => {
  const formal = rulesOf(['register: 합니다체']);
  const casual = rulesOf(['register: 해요체']);
  const mixed = rulesOf(['register: 혼용']);

  assert.ok(checkText('확인했어요.', formal, 'chat').length > 0, '합니다체에서 해요체는 걸립니다');
  assert.equal(checkText('확인했습니다.', formal, 'chat').length, 0);

  assert.ok(checkText('확인했습니다.', casual, 'chat').length > 0, '해요체에서 합니다체는 걸립니다');
  assert.equal(checkText('확인했어요.', casual, 'chat').length, 0);

  assert.equal(checkText('확인했습니다.', mixed, 'chat').length, 0, '혼용에서는 두 말투가 모두 통과합니다');
  assert.equal(checkText('확인했어요.', mixed, 'chat').length, 0);
});

test('`안 해요`나 `API예요`처럼 한글 음절 바로 뒤에 붙지 않은 어미도 잡는다', () => {
  /* 예전 검사기는 어미 바로 앞에 한글 음절이 붙어 있어야만 어미를 찾았으므로 띄어 쓴 `해요`를 놓쳤습니다. */
  const formal = rulesOf(['register: 합니다체']);
  for (const text of ['설정을 바꿔야 해요.', '오늘은 배포 안 해요.', '배포를 해요.', '정말 꼭 해요?', '해요.', '이 값은 API예요.']) {
    assert.deepEqual(names(checkText(text, formal, 'doc')), ['wrong-register'], text);
  }
  for (const text of ['해요체로 쓰지 않습니다.', '`해요`는 해요체 어미입니다.', '"해요"라고 쓰지 않습니다.', '해요체와 합니다체를 섞지 않습니다.']) {
    assert.equal(checkText(text, formal, 'doc').length, 0, text);
  }
  /* 명령 어미도 금지 어미와 같은 함수로 찾으므로 앞말과 띄어 쓴 `하세요`, `하라`, `하십시오`도 잡습니다. */
  const casual = rulesOf(['register: 해요체', 'imperative-endings: 하세요, 하십시오, 하라']);
  assert.deepEqual(names(checkText('빨리 하세요.', casual, 'chat')), ['imperative-to-human']);
  assert.deepEqual(names(checkText('그렇게 하라.', casual, 'chat')), ['imperative-to-human']);
  assert.deepEqual(names(checkText('탭을 **새로고침**하세요.', casual, 'chat')), ['imperative-to-human'], '굵게 표시한 말 바로 뒤에 붙은 명령 어미도 잡습니다');
  assert.equal(checkText('이렇게 하라는 뜻이에요.', casual, 'chat').length, 0, '`하라` 뒤에 글자가 이어지면 명령으로 보지 않습니다');
  const formalAnswer = rulesOf(['register: 합니다체', 'imperative-endings: 하십시오, 하라']);
  assert.deepEqual(names(checkText('이렇게 하십시오.', formalAnswer, 'chat')), ['imperative-to-human']);
});

test('`뭐 하세요?`처럼 물음표로 끝나는 질문은 명령으로 잡지 않는다', () => {
  /* `뭐 하세요?`는 질문입니다. 앞말과 띄어 쓴 `하세요`를 찾게 고치면서 이런 질문까지 명령으로 잡을 뻔했습니다. */
  const casual = rulesOf(['register: 해요체', 'imperative-endings: 하세요, 하십시오']);
  for (const text of ['지금 뭐 하세요?', '어떻게 하세요?', '이 방식을 원하세요?']) {
    assert.equal(checkText(text, casual, 'chat').length, 0, text);
  }
  assert.deepEqual(names(checkText('이렇게 하세요.', casual, 'chat')), ['imperative-to-human']);
});

test('예전 말투 이름 `다나까체`와 문법 용어 `하십시오체`는 `합니다체`로 읽는다', () => {
  /* 0.3.0까지 설치한 프로젝트의 규칙 문서에는 `register: 다나까체`가 남아 있습니다. */
  for (const name of ['다나까체', '하십시오체']) {
    const r = rulesOf([`register: ${name}`]);
    assert.equal(r.register, '합니다체', `${name}를 합니다체로 읽어야 합니다`);
    assert.ok(checkText('확인했어요.', r, 'chat').length > 0, `${name} 규칙에서 해요체는 걸립니다`);
    assert.equal(checkText('확인했습니다.', r, 'chat').length, 0, `${name} 규칙에서 합니다체는 통과합니다`);
    assert.equal(withRegister(rulesOf(['register: 해요체']), name).register, '합니다체');
  }
  assert.equal(canonicalRegister('해요체'), '해요체');
  assert.equal(canonicalRegister('알수없는말투'), '알수없는말투', '모르는 이름은 바꾸지 않습니다');
});

test('명령형을 고치라고 안내할 때는 프로젝트 말투로 쓴 요청을 예로 든다', () => {
  /* 해요체 프로젝트에 `~해 주십시오`를 권하면 Claude가 그대로 따라 써서 한 글에 두 말투가 섞입니다. */
  const cases = [
    { register: '해요체', imperative: '값을 확인하세요.', request: '확인해 주세요', other: '주십시오' },
    { register: '합니다체', imperative: '값을 확인하십시오.', request: '확인해 주십시오', other: '주세요' },
    { register: '혼용', imperative: '값을 확인하세요.', request: '확인해 주십시오', other: '주세요' },
  ];
  for (const { register, imperative, request, other } of cases) {
    const r = rulesOf([`register: ${register}`, 'imperative-endings: 하세요, 하십시오']);
    const found = checkText(imperative, r, 'chat');
    assert.deepEqual(names(found), ['imperative-to-human'], `${register} 프로젝트에서는 imperative-to-human만 걸려야 합니다: ${JSON.stringify(names(found))}`);
    assert.ok(found[0].detail.includes(request), `${register} 프로젝트의 안내에 예로 든 요청이 없습니다`);
    assert.ok(!found[0].detail.includes(other), `${register} 프로젝트의 안내에 다른 말투의 요청이 들어 있습니다`);
    assert.equal(checkText(`값을 ${request}.`, r, 'chat').length, 0, `예로 든 요청은 ${register} 검사를 통과해야 합니다`);
  }
});

test('해요체에서 `아니다`를 합니다체로 보지 않는다', () => {
  /* `아니다`는 `~니다`로 끝나지만 기본형입니다. */
  const r = rulesOf(['register: 해요체', 'imperative-exempt: 아니다']);
  assert.equal(checkText('그것은 사실이 아니다', r, 'doc').length, 0);
  assert.ok(checkText('그것은 사실입니다', r, 'doc').length > 0);
});

test('말투 이름을 알 수 없으면 어미를 금지하지 않는다', () => {
  /* 알 수 없는 이름 때문에 검사기가 멈추면 그때부터 어떤 규칙도 적용되지 않습니다. */
  const r = rulesOf(['register: 알수없는말투']);
  assert.equal(r.bannedRegisterEndings.length, 0);
  assert.ok(Object.keys(REGISTER_BANNED_ENDINGS).length >= 3);
});

/* ---------------------------------------------------------------------------  생성 표시  --------------------------------------------------------------------------- */

const ATTRIBUTION = rulesOf(['banned-attribution: Generated with [Claude Code], Generated with Claude Code, noreply@anthropic.com']);

test('Claude Code가 commit 메시지와 PR 설명 끝에 붙이는 생성 표시를 차단한다', () => {
  const lines = [
    '🤖 Generated with [Claude Code](https://claude.com/claude-code)',
    'Generated with [Claude Code](https://claude.com/claude-code)',
    'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>',
    'co-authored-by: claude <noreply@anthropic.com>',
  ];
  for (const line of lines) {
    for (const target of ['commit', 'chat', 'doc']) {
      const found = checkText(`feat: 로그인 API에 rate limit 추가\n\n한도를 넘으면 429를 반환합니다.\n\n${line}\n`, ATTRIBUTION, target);
      assert.ok(names(found).includes('ai-attribution'), `${target}에서 걸려야 합니다: ${line}`);
      assert.equal(found.find((v) => v.rule === 'ai-attribution').line, 5, '생성 표시가 있는 줄을 보고해야 합니다');
    }
  }
});

test('답변의 코드 블록 안에 쓴 PR 설명에 생성 표시가 있어도 오류로 보고한다', () => {
  const answer = '```markdown\n## 변경 내용\n\n- 재시도를 추가했습니다.\n\nGenerated with [Claude Code](https://claude.com/claude-code)\n```';
  assert.ok(names(checkText(answer, ATTRIBUTION, 'chat')).includes('ai-attribution'));
});

test('생성 표시를 언급하기만 한 문장과 사용자가 정한 공동 작성자 줄은 차단하지 않는다', () => {
  const allowed = [
    'feat: 재시도 추가\n\nCo-Authored-By: mikdren <bot-sidekick@nerd.kim>',
    'feat: 재시도 추가\n\nCo-Authored-By: Claude Bernard <claude.bernard@example.fr>',
    'Claude Code로 생성한 코드를 검토했습니다.',
    '설치하면 `Generated with [Claude Code]` 줄을 붙이지 않습니다.',
    '커밋 메시지에서 Co-Authored-By: Claude 줄을 지웠습니다.',
    'PR 설명 끝의 Generated with [Claude Code] 줄도 지웠습니다.',
  ];
  for (const text of allowed) {
    for (const target of ['chat', 'doc', 'commit']) {
      assert.ok(!names(checkText(text, ATTRIBUTION, target)).includes('ai-attribution'), `${target}: ${text}`);
    }
  }
});

test('`banned-attribution` 키가 없는 예전 규칙에서도, 규칙 문서를 읽지 못했을 때도 생성 표시를 차단한다', () => {
  /* 0.3.0까지 설치한 뒤 직접 고친 규칙에는 이 키가 없습니다. */
  const old = rulesOf(['register: 합니다체', 'banned-address: 당신']);
  assert.ok(old.bannedAttribution.length > 0);
  assert.ok(names(checkText('정리했습니다.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>', old, 'commit')).includes('ai-attribution'));
  const missing = loadRules(join(mkdtempSync(join(tmpdir(), 'korean-style-')), '없는파일.md'));
  assert.ok(names(checkText('정리했습니다.\n\nGenerated with [Claude Code](https://claude.com/claude-code)', missing, 'commit')).includes('ai-attribution'));
});

test('`banned-attribution`이 비어 있으면 생성 표시를 차단하지 않는다', () => {
  const off = rulesOf(['banned-attribution:']);
  assert.deepEqual(off.bannedAttribution, []);
  assert.equal(checkText('Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>', off, 'commit').length, 0);
});

test('소스 파일은 주석만 검사한다', () => {
  /* 검사기가 코드까지 검사하던 때는 코드에서 오검출이 가장 많이 나왔습니다. */
  const r = rulesOf(['register: 합니다체', 'max-comma-per-sentence: 2', 'loanword-spelling: 워크플로우=워크플로']);
  const source = [
    "const CASES = ['워크플로우', '확인했어요', '당신', '보여집니다', '항목'];",
    '// 이 주석의 워크플로우는 걸려야 합니다.',
  ].join('\n');
  const got = names(checkText(source, r, 'comment', { path: 'a.mjs' }));
  assert.deepEqual(got, ['loanword-spelling'], `주석 하나만 걸려야 하는데 ${JSON.stringify(got)}입니다`);
});

test('경로가 없으면 주석을 뽑지 못하므로 검사하지 않는다', () => {
  const r = rulesOf(['loanword-spelling: 워크플로우=워크플로']);
  assert.equal(checkText('// 워크플로우', r, 'comment').length, 0);
});

test('확장자를 모르는 파일은 산문으로 읽지 않는다', () => {
  assert.equal(commentSyntaxOf('a.unknown'), null);
  assert.equal(koreanCommentsOf('한국어 산문입니다.', 'a.unknown').trim(), '');
});

test('문자열 안에 있는 `//` 뒤는 주석으로 보지 않는다', () => {
  const src = 'const u = "https://example.com/워크플로우";\n';
  assert.equal(koreanCommentsOf(src, 'a.mjs').trim(), '', '문자열은 주석이 아닙니다');
});

test('Python 삼중 따옴표 문자열은 주석으로 본다', () => {
  const src = '"""\n확인했어요.\n"""\nx = 1\n';
  assert.ok(koreanCommentsOf(src, 'a.py').includes('확인했어요'));
});

test('닫히지 않은 따옴표가 있어도 그 뒤의 주석을 뽑는다', () => {
  /* 따옴표가 파일 끝까지 이어진다고 보면 그 아래 주석은 하나도 검사하지 못합니다. */
  const src = 'const bad = "닫히지 않음\n// 이 주석은 보여야 합니다.\n';
  assert.ok(koreanCommentsOf(src, 'a.mjs').includes('이 주석은 보여야 합니다'));
});

test('주석 표시는 어절 수에 넣지 않는다', () => {
  const extracted = koreanCommentsOf('// 확인했습니다 그리고 정리했습니다\n', 'a.mjs');
  assert.ok(!extracted.includes('//'), '`//` 기호가 남으면 어절 수에 들어갑니다');
  assert.ok(extracted.includes('확인했습니다'));
});

test('주석만 뽑아 검사해도 원래 줄 번호를 보고한다', () => {
  const src = ['const a = 1;', 'const b = 2;', '// 워크플로우를 확인합니다.'].join('\n');
  const r = rulesOf(['loanword-spelling: 워크플로우=워크플로']);
  const v = checkText(src, r, 'comment', { path: 'a.mjs' });
  assert.equal(v.length, 1);
  assert.equal(v[0].line, 3, '주석이 있는 줄을 가리켜야 합니다');
});

test('onlyComments는 길이를 바꾸지 않는다', () => {
  const src = 'const a = 1; // 확인\nconst b = 2;\n';
  assert.equal(onlyComments(src, commentSyntaxOf('a.mjs')).length, src.length);
});

/* ---------------------------------------------------------------------------  코드 블록  --------------------------------------------------------------------------- */

test('코드 블록 안에는 낱말 규칙을 적용하고 문장 규칙은 적용하지 않는다', () => {
  const r = rulesOf([
    'loanword-spelling: 워크플로우=워크플로',
    'max-comma-per-sentence: 2',
    'conjunctive-adverbs: 그러나',
  ]);
  const word = '아래를 확인합니다.\n```\n워크플로우 확인\n```';
  assert.deepEqual(names(checkText(word, r, 'doc')), ['loanword-spelling']);
  const command = '아래를 실행합니다.\n```\nterragrunt force-unlock 1234\n```';
  assert.equal(checkText(command, r, 'doc').length, 0);
});

test('코드 블록 안에서는 차별로 읽힐 수 있는 용어와 `여러 파일들` 같은 복수 표현을 찾지 않는다', () => {
  const r = rulesOf(['plural-quantifiers: 여러', 'inclusive-terms: blacklist=Blocklist']);
  assert.deepEqual(names(checkText('여러 파일들을 blacklist에 추가합니다.', r, 'doc')).sort(), ['inclusive-term', 'redundant-plural']);
  assert.equal(checkText('아래를 실행합니다.\n```\n여러 파일들을 blacklist에 추가\n```', r, 'doc').length, 0);
});

test('코드 블록 안을 따로 검사할 때 규칙 블록은 뺀다', () => {
  /* 규칙 블록에는 금지할 낱말이 그대로 적혀 있습니다. */
  const r = rulesOf(['loanword-spelling: 워크플로우=워크플로']);
  const doc = ['문서입니다.', '```' + RULE_FENCE, 'loanword-spelling: 워크플로우=워크플로', '```'].join('\n');
  assert.equal(checkText(doc, r, 'doc').length, 0);
});

/* 다른 사람이나 model이 쓴 글을 인용 표시 사이에 옮겨 적은 문서입니다. 인용한 글에는 가운뎃점과 해요체 문장이 그대로 들어 있습니다. */
const QUOTE_RULES = ['register: 합니다체', 'banned-char: middot', 'quote-marker: korean-style-quote'];
const QUOTED_ANSWER = (close = '<!-- /korean-style-quote -->') =>
  ['아래는 받은 답변입니다.', '', '<!-- korean-style-quote -->', '> 결제 API·DB를 확인해 보세요.', close, '', '설명을 마칩니다.'].join('\n');

test('문서에서 인용 표시 사이에 옮겨 적은 글은 검사하지 않는다', () => {
  const r = rulesOf(QUOTE_RULES);
  assert.equal(checkText(QUOTED_ANSWER(), r, 'doc').length, 0, '인용 구간은 검사하지 않아야 합니다');
  const outside = `${QUOTED_ANSWER()}\n이 줄은 인용 밖이에요.`;
  assert.deepEqual(names(checkText(outside, r, 'doc')), ['wrong-register'], '인용 구간 밖은 계속 검사해야 합니다');
});

test('답변과 commit 메시지에서는 인용 표시 사이도 검사한다', () => {
  /* 답변이나 commit 메시지를 인용 표시로 감싸서 검사를 피하지 못하게 합니다. */
  const r = rulesOf(QUOTE_RULES);
  for (const target of ['chat', 'commit']) {
    assert.ok(names(checkText(QUOTED_ANSWER(), r, target)).includes('banned-char'), `${target} 검사에서도 가운뎃점을 잡아야 합니다`);
  }
});

test('닫는 인용 표시가 없으면 여는 표시 뒤도 검사한다', () => {
  const r = rulesOf(QUOTE_RULES);
  assert.ok(names(checkText(QUOTED_ANSWER(''), r, 'doc')).includes('banned-char'));
});

test('`quote-marker` 키가 없는 예전 규칙에서도 기본 인용 표시를 따른다', () => {
  /* 직접 고친 예전 규칙에는 이 키가 없습니다. 문서에 넣은 인용 표시는 그래도 지켜야 합니다. */
  const r = rulesOf(['register: 합니다체', 'banned-char: middot']);
  assert.equal(checkText(QUOTED_ANSWER(), r, 'doc').length, 0);
});

test('`quote-marker`가 비어 있으면 인용 표시가 있어도 검사한다', () => {
  const r = rulesOf(['register: 합니다체', 'banned-char: middot', 'quote-marker:']);
  assert.ok(names(checkText(QUOTED_ANSWER(), r, 'doc')).includes('banned-char'));
});

test('onlyFenced는 코드 블록 안쪽만 남기고 여닫는 줄과 바깥은 공백으로 바꾼다', () => {
  const doc = '밖입니다.\n```\n안입니다.\n```\n';
  const inner = onlyFenced(doc);
  assert.ok(inner.includes('안입니다'));
  assert.ok(!inner.includes('밖입니다'));
  assert.ok(!inner.includes('```'));
  assert.equal(inner.length, doc.length);
});

test('stripCode는 길이를 바꾸지 않는다', () => {
  const doc = '앞 `코드` 뒤\n```\n안\n```\n';
  assert.equal(stripCode(doc).length, doc.length);
});

/* 백틱 네 개로 연 코드 블록 안에 백틱 세 개로 감싼 예제 코드가 들어 있는 문서입니다. */
const NESTED_FENCE = ['밖입니다.', '````markdown', '주석을 달았어요.', '```js', 'const a = 1;', '```', '안쪽 끝입니다.', '````', '다시 밖입니다.'].join('\n');

test('백틱 네 개로 연 코드 블록은 그 안의 백틱 세 개 줄에서 닫히지 않는다', () => {
  const stripped = stripCode(NESTED_FENCE);
  assert.ok(stripped.includes('밖입니다') && stripped.includes('다시 밖입니다'));
  for (const inside of ['주석을 달았어요', 'const a', '안쪽 끝입니다']) assert.ok(!stripped.includes(inside), `${inside} 줄은 코드 블록 안입니다`);
  const inner = onlyFenced(NESTED_FENCE);
  assert.ok(inner.includes('주석을 달았어요') && inner.includes('안쪽 끝입니다'));
  assert.ok(!inner.includes('다시 밖입니다'));
  /* 바깥 블록 전체를 코드 블록 하나로 보므로 그 안의 해요체 문장은 코드 블록 검사에서 잡습니다. */
  assert.ok(names(checkText(NESTED_FENCE, rulesOf(['register: 합니다체']), 'doc')).includes('wrong-register'));
});

test('물결표로 연 부분도 코드 블록으로 본다', () => {
  const doc = ['밖입니다.', '~~~', '안입니다.', '~~~', '다시 밖입니다.'].join('\n');
  assert.ok(!stripCode(doc).includes('안입니다'));
  assert.ok(onlyFenced(doc).includes('안입니다'));
});

test('한 줄 안에서 백틱 세 개로 감싼 코드 뒤의 줄은 코드 블록으로 보지 않는다', () => {
  const doc = ['```npm test```로 실행합니다.', '다음 줄은 산문입니다.'].join('\n');
  const stripped = stripCode(doc);
  assert.ok(!stripped.includes('npm test'));
  assert.ok(stripped.includes('로 실행합니다') && stripped.includes('다음 줄은 산문입니다'));
});

test('닫지 않은 코드 블록은 글 끝까지 이어진다', () => {
  const doc = ['밖입니다.', '```', '안입니다.', '끝까지 안입니다.'].join('\n');
  const stripped = stripCode(doc);
  assert.ok(stripped.includes('밖입니다') && !stripped.includes('끝까지 안입니다'));
});

test('줄바꿈으로 나뉜 문장을 한 문장으로 잇는다', () => {
  /* 줄마다 따로 검사하면 한 문장을 여러 줄로 나눠 쓰기만 해도 문장 단위 규칙에 걸리지 않습니다. */
  const wrapped = '이 문장은 첫 줄에서 시작해서\n다음 줄로 이어집니다.';
  const got = sentencesOf(wrapped);
  assert.equal(got.length, 1, `한 문장이어야 하는데 ${got.length}개입니다`);
});

test('표의 한 줄은 칸 경계에서 자른다', () => {
  const table = '| 첫 칸입니다. | 둘째 칸입니다. |';
  assert.ok(sentencesOf(table).length >= 2);
});

test('제목은 문장이 아니다', () => {
  assert.equal(sentencesOf('# 제목입니다').length, 0);
});

test('목록 항목은 이어지는 줄까지 한 단위로 묶는다', () => {
  const list = ['- **첫째입니다.** 설명이', '  이어집니다.', '- **둘째입니다.** 설명입니다.'].join('\n');
  const units = unitsOf(list);
  assert.equal(units.length, 2, `항목 둘이어야 하는데 ${units.length}개입니다`);
});

test('어절 수는 공백으로 나눠 계산한다', () => {
  assert.equal(wordCount('한 줄 주석'), 3);
  assert.equal(wordCount('   '), 0);
});

test('도구 입력의 산문을 필드 이름으로 찾는다', () => {
  /* 필드의 전체 경로를 규칙에 적으면 Claude Code가 도구 입력을 한 단계 더 감싸기만 해도 그 규칙은 아무것도 잡지 못합니다. 그런데도 겉으로는 규칙이 계속 적용되는 것처럼 보입니다. */
  const r = rulesOf(['chat-tool-fields: AskUserQuestion.question, AskUserQuestion.label', 'register: 합니다체']);
  const input = { questions: [{ question: '확인했어요?', options: [{ label: '당신 선택' }, { label: '괜찮습니다' }] }] };
  const found = toolFieldTexts('AskUserQuestion', input, r);
  assert.equal(found.length, 3, `필드 셋이어야 하는데 ${found.length}개입니다`);
  const problems = checkToolCall('AskUserQuestion', input, r);
  assert.ok(problems.length >= 1);
  assert.ok(
    problems.every((p) => typeof p.where === 'string' && p.where.length > 0),
    '어느 필드인지 말해야 합니다',
  );
});

test('필드마다 따로 본다', () => {
  /* 한국어 질문과 영어 선택지를 합쳐서 검사하면 통과하지만 따로 검사하면 영어 선택지가 걸립니다. */
  const r = rulesOf([
    'chat-tool-fields: AskUserQuestion.question, AskUserQuestion.label',
    'korean-required-min-chars: 20',
  ]);
  const input = {
    questions: [{ question: '어느 쪽으로 하시겠습니까?', options: [{ label: 'Deploy to production immediately now' }] }],
  };
  assert.ok(checkToolCall('AskUserQuestion', input, r).length > 0);
});

test('등록되지 않은 도구는 보지 않는다', () => {
  const r = rulesOf(['chat-tool-fields: AskUserQuestion.question']);
  assert.equal(toolFieldTexts('Bash', { command: '확인했어요' }, r).length, 0);
});

test('자모가 분리된(NFD) 한글도 완성형과 똑같이 검사한다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  const r = rulesOf([
    'double-passive: 보여=보이',
    'loanword-spelling: 워크플로우=워크플로, 디렉토리=디렉터리',
    'register: 합니다체',
  ]);
  const sentence = '이것은 보여집니다. 워크플로우와 디렉토리를 확인합니다.';

  const composed = checkText(sentence.normalize('NFC'), r, 'doc');
  const decomposed = checkText(sentence.normalize('NFD'), r, 'doc');

  assert.ok(composed.length >= 3, `완성형에서 위반이 셋 이상 나와야 합니다: ${names(composed)}`);
  assert.deepEqual(names(decomposed), names(composed), '자모가 분리된(NFD) 글의 검사 결과가 완성형과 다르게 나왔습니다');
});

test('자모가 분리된(NFD) 한글을 한국어가 없는 글로 보지 않는다', () => {
  const r = rulesOf(['korean-required-min-chars: 20', 'register: 합니다체']);
  const decomposed = '이 문장은 한국어로 쓰였고 충분히 깁니다.'.normalize('NFD');
  assert.equal(names(checkText(decomposed, r, 'chat')).includes('korean-required'), false);
});

test('subagent prompt의 번역투와 이중피동을 잡는다', () => {
  /* Output style은 subagent에 적용되지 않으므로 prompt만이라도 여기서 검사합니다. */
  const r = rulesOf([
    'agent-tool-fields: Task.prompt',
    'translationese-patterns: 에 의하여=~로',
    'double-passive: 읽혀=읽히',
    'register: 합니다체',
  ]);
  const input = { prompt: '이 파일은 검사기에 의하여 읽혀집니다. 결과를 보고하십시오.', subagent_type: 'explorer' };
  const problems = checkToolCall('Task', input, r, 'doc');
  assert.deepEqual(names(problems), ['double-passive', 'translationese'], '번역투와 이중피동을 잡아야 합니다');
  assert.ok(problems.every((p) => typeof p.where === 'string' && p.where.length > 0));
});

test('영어로 쓴 subagent prompt는 거부하지 않는다', () => {
  /* 규칙을 어긴 한국어 prompt를 차단하는 것보다 영어 prompt를 통과시키는 것이 더 중요합니다. */
  const r = rulesOf(['agent-tool-fields: Task.prompt', 'korean-required-min-chars: 20', 'register: 합니다체']);
  const input = { prompt: 'Read scripts/lib/text.mjs and report the sentence splitting contract in detail.' };
  assert.equal(checkToolCall('Task', input, r, 'doc').length, 0);
});

test('chat-tool-fields와 agent-tool-fields가 서로 섞이지 않는다', () => {
  const r = rulesOf(['chat-tool-fields: AskUserQuestion.question', 'agent-tool-fields: Task.prompt']);
  assert.equal(toolFieldTexts('Task', { prompt: '확인했습니다' }, r, 'chatToolFields').length, 0);
  assert.equal(toolFieldTexts('AskUserQuestion', { question: '확인했습니까' }, r, 'agentToolFields').length, 0);
  assert.equal(toolFieldTexts('Task', { prompt: '확인했습니다' }, r, 'agentToolFields').length, 1);
});

test('glob의 `**`는 그 자리에 directory가 없어도 일치한다', () => {
  assert.ok(globToRegExp('docs/**/*.md').test('docs/a.md'));
  assert.ok(globToRegExp('docs/**/*.md').test('docs/x/y/a.md'));
  assert.ok(!globToRegExp('docs/*.md').test('docs/x/a.md'));
});

test('skip-globs에 든 경로는 문서인지 소스 파일인지 따지기 전에 건너뛴다', () => {
  const r = rulesOf(['skip-globs: docs/archive.md']);
  assert.equal(targetForPath('docs/archive.md', r), null);
  assert.equal(targetForPath('docs/other.md', r), 'doc');
  assert.equal(targetForPath('src/a.ts', r), 'comment');
  assert.equal(targetForPath('a.png', r), null);
});

test('두 번 parse해도 목록의 항목 수가 증가하지 않는다', () => {
  /* 기본값을 참조로 복사하면 다시 parse할 때 같은 배열에 항목을 또 넣으므로 위반 하나를 두 번 보고합니다. */
  const block = 'banned-address: 당신\nconjunctive-adverbs: 그러나';
  const a = parseRuleBlock(block);
  const b = parseRuleBlock(block);
  assert.equal(a.bannedAddress.length, b.bannedAddress.length);
  assert.equal(a.conjunctiveAdverbs.length, 1);
});

test('주석 줄과 빈 줄은 규칙이 아니다', () => {
  const r = parseRuleBlock('# banned-address: 주석입니다\n\nbanned-address: 당신\n');
  assert.deepEqual(r.bannedAddress, ['당신']);
});

test('대신 쓸 표현을 적지 않은 항목에는 고칠 안을 지어내지 않는다', () => {
  const r = rulesOf(['translationese-patterns: 를 통해']);
  assert.equal(r.translationesePatterns.get('를 통해'), '');
  const v = checkText('로그를 통해 확인했습니다.', r, 'doc');
  assert.equal(v.length, 1);
  assert.ok(!v[0].detail.includes('수정할 수도 있습니다'), '수정안을 지어내지 않아야 합니다');
});

test('값을 0으로 두면 그 규칙이 꺼진다', () => {
  const off = rulesOf(['max-comma-per-sentence: 0']);
  const many = '하나를 했고, 둘을 했고, 셋을 했고, 넷을 했습니다.';
  assert.equal(checkText(many, off, 'doc').filter((v) => v.rule === 'comma-per-sentence').length, 0);
});

test('알 수 없는 검사 종류면 예외를 던진다', () => {
  assert.throws(() => checkText('확인했습니다.', rulesOf([]), '없는종류'));
});

test('빈 텍스트는 통과한다', () => {
  const r = rulesOf(['register: 합니다체']);
  assert.equal(checkText('', r, 'chat').length, 0);
  assert.equal(checkText('   \n  ', r, 'chat').length, 0);
});

/* ---------------------------------------------------------------------------  대조 구문  --------------------------------------------------------------------------- */

/* `docs/rules.md`와 같은 한도입니다. 네 번 이상 나와야 밀도를 따집니다. */
const contrastRules = () => rulesOf(['max-contrast-per-1k: ko=0.8, en=0.5', 'density-rule-floor: 4', 'density-margin: 2']);

/* 최소 횟수를 1로, 여유를 0으로 두어 한 번만 나와도 밀도를 따지게 합니다. 표현 하나를 대조 구문 횟수에 넣는지만 봅니다. */
const contrastOnce = () => rulesOf(['max-contrast-per-1k: ko=0.8, en=0.5', 'density-rule-floor: 1', 'density-margin: 0']);

test('`docs/rules.md`와 같은 한도에서는 짧은 글에 `A가 아니라 B`가 네 번 나오면 걸린다', () => {
  const text = [
    '원인은 코드가 아니라 설정입니다.',
    '고칠 곳은 서버가 아니라 클라이언트입니다.',
    '필요한 것은 재시작이 아니라 롤백입니다.',
    '바꿀 것은 값이 아니라 순서입니다.',
  ].join(' ');
  assert.deepEqual(names(checkText(text, contrastRules(), 'doc')), ['contrast-density']);
});

test('`A가 아니라 B`, `~라기보다`, `rather than`을 대조 구문 횟수에 넣는다', () => {
  for (const text of [
    '원인은 코드가 아니라 설정입니다.',
    '필요한 것은 재시작이 아니라 롤백입니다.',
    '고칠 것은 서버를 늘리는 게 아니라 쿼리를 줄이는 것입니다.',
    '바꿀 것은 값이 아니라, 순서입니다.',
    '원인은 코드가\n아니라 설정입니다.',
    '이것은 버그라기보다 설계 문제입니다.',
    'Use the queue rather than polling.',
  ]) {
    assert.deepEqual(names(checkText(text, contrastOnce(), 'doc')), ['contrast-density'], text);
  }
});

test('`뿐만 아니라`처럼 내용을 덧붙이는 표현과 `다름이 아니라`는 대조 구문 횟수에 넣지 않는다', () => {
  /* 실제로 있었던 결함을 재현합니다. */
  for (const text of [
    '로그뿐만 아니라 지표도 확인했습니다.',
    '서버뿐 아니라 클라이언트도 고쳤습니다.',
    '설정뿐만이 아니라 코드도 바꿨습니다.',
    '문서뿐이 아니라 테스트도 추가했습니다.',
    '속도만이 아니라 정확도도 봅니다.',
    '다름이 아니라 일정 때문에 연락드렸습니다.',
  ]) {
    assert.equal(checkText(text, contrastOnce(), 'doc').length, 0, text);
  }
});

test('`아니라는`, `아니라면`, `아니라고`, `아니라서`, `아니라도` 같은 활용형은 대조 구문이 아니다', () => {
  for (const text of [
    '버그가 아니라는 뜻입니다.',
    '설정이 아니라면 코드를 봅니다.',
    '서버가 아니라고 답했습니다.',
    '원인이 아니라서 넘어갔습니다.',
    '정답이 아니라도 기록합니다.',
  ]) {
    assert.equal(checkText(text, contrastOnce(), 'doc').length, 0, text);
  }
});
