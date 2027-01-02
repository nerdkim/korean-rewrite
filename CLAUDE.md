# 작업 지침

이 repository는 다른 프로젝트에 한국어 작성 skill과 문체 검사기를 설치하는 도구입니다.
Claude Code, Codex, Gemini CLI가 이 파일을 함께 읽습니다. `AGENTS.md`와 `GEMINI.md`는 `CLAUDE.md`를 가리키는 symlink이므로 `CLAUDE.md`만 수정하고 symlink는 수정하지 않습니다.

## 한국어 작성 원칙

- 처음부터 한국어로 생각합니다. 계획, 메모, 추론도 한국어로 하고 영어로 떠올린 문장을 한국어로 옮기지 않습니다.
- Model이 읽는 지시문(output style, skill, 말투별 문구, `korean-writer`와 `korean-reviewer` agent, 검토 hook이 검토 model에게 주는 지시, 이 파일)도 한국어로 씁니다. 사람이 읽는 문서, 메시지, commit 메시지, release note도 한국어로 씁니다.
- 답변을 포함한 모든 글을 업무 문서처럼 격식 있는 문어체로 씁니다. 말투는 합니다체이며 서술은 `~합니다`, 요청은 `~해 주십시오`로 끝냅니다. 답변, PR과 issue에 올리는 글의 과거형은 `수정하였습니다`처럼 줄이지 않고 씁니다. Commit 메시지 본문은 `수정함`처럼 `~함`으로 끝냅니다. 파일에서는 그 파일에 쓰던 꼴을 따르고 새 파일에서는 한 가지 꼴로 통일합니다.
- 목표는 뜻을 지키는 자연스러운 한국어입니다. 문체 취향을 문법 오류처럼 다루지 않습니다.
- 글을 쓰기 전에 상대가 확인하려는 질문을 정하고 결론, 사유, 예외, 다음 조치 순서로 씁니다. 작업 경위, 계산 과정, 당연히 지킨 조건처럼 없어도 상대의 판단이나 행동이 달라지지 않는 내용은 쓰지 않습니다. 다만, 실패한 결과와 완료하지 못한 일은 반드시 씁니다. 다 쓴 뒤에는 한 문장씩 읽으며 상대가 이어서 물을 질문에 답했는지 확인합니다. 자세한 순서는 skill의 '작성 순서' 절에 있습니다.
- 글의 종류와 분야에 맞는 용어를 씁니다. 보고서와 검토 의견에는 `배상할 돈`이 아니라 `손해배상금`처럼 그 분야의 계약서와 법령에 나오는 용어를 쓰고, 개발 문서에는 개발팀이 쓰는 용어를 씁니다. 메모에 대화체로 적힌 단어는 그대로 옮기지 않으며, `고치다`, `바꾸다`, `막다`보다 `수정하다`, `변경하다`, `차단하다`처럼 회사에서 실제로 쓰는 표현을 씁니다. 자세한 규칙은 skill의 '상황에 맞는 용어' 절과 '실무 표현' 절에 있습니다.
- 작성 규칙은 `korean-rewrite` skill에, 근거와 출처는 `docs/writing.md`에 있습니다. 작성 순서, 글의 예, 용어처럼 모든 글에 필요한 규칙은 `skill/korean-rewrite/SKILL.md`에 둡니다. 같은 directory의 `references/genres.md`에는 글 종류별 관례를, `references/wording.md`에는 낱말과 용어 목록을, `references/translation.md`에는 번역과 교정 규칙을, `references/examples.md`에는 나머지 수정한 예를 둡니다. Output style(`output-styles/korean-style.md`)에는 말투와 모든 답변에 적용할 규칙만 둡니다. `SKILL.md`와 output style의 길이는 test가 제한하므로 규칙을 추가할 때는 중복된 규칙을 먼저 삭제합니다.
- Claude Code에서는 session에서 처음 한국어를 쓰기 전에 skill을 호출합니다. 대화를 압축한 뒤 context에 skill 본문이 없으면 한국어를 쓰기 전에 다시 호출합니다. Skill을 거치지 않은 한국어 파일과 commit은 hook이 차단합니다. 다른 agent는 한국어를 쓰기 전에 skill 파일을 읽습니다.
- Claude Code에서는 파일, commit 메시지, PR과 issue에 올리는 글에 한글을 한 번에 200자 이상 쓰려면 그 글을 직접 쓰지 않고 `korean-writer` agent(`agents/korean-writer.md`)에게 맡깁니다. 맡길 때는 독자, 글 종류와 분야, 말투, 상대가 확인하려는 질문과 답, 꼭 담을 내용, 참고할 사실을 적은 메모를 넘깁니다. 꼭 담을 내용에는 상대가 알아야 할 것만 적고 작업 경위와 계산 과정은 적지 않습니다. 같은 요청에서 이 agent를 호출하지 않고 쓴 글도 hook이 차단합니다. Claude Code가 아닌 agent는 글을 맡기지 않고 skill 파일을 읽은 뒤 직접 씁니다.
- Claude Code에서는 요청을 마칠 때 검토 hook이 그 요청에서 쓴 한국어를 검토 model(기본값 Sonnet)에게 다시 읽혀 지적을 돌려줍니다. 파일에 대한 지적이 맞고 수정해도 뜻이 달라지지 않으면 그 줄을 수정합니다. Commit 메시지는 push하기 전에만 수정합니다. 답변에 대한 지적은 다음 답변부터 반영하고 앞 답변을 수정해 다시 보여 주지 않습니다. 다른 agent에는 이 hook이 적용되지 않습니다.
- 번역투는 외국어 원문의 낱말, 문장 구조, 표현 방식을 그대로 따라 쓴 표현입니다. 같은 뜻의 자연스러운 한국어 표현이 있는데도 원문의 흔적이 드러납니다. 번역투는 쓰지 않습니다. 사전에 오른 정상 용법(`요청에 대한 응답`, `VPN을 통해 사내망에 접속합니다`)은 번역투로 보지 않으며 이런 표현을 피하려고 명사를 나열하지 않습니다. 다만, `~할 필요가 있다`, `회의를 가지다`, `에서의`처럼 업무 글에 더 알맞은 말이 있는 표현은 사전에 있어도 쓰지 않습니다.
- 영어를 낱말 단위로 옮기지 않습니다. 내가 영어로 한 생각과 프로젝트 개념의 영어 이름도 마찬가지입니다. 누가 무엇을 하는지 드러나게 쓰고 내부 동작의 이름 대신 독자가 화면에서 보는 것을 설명합니다. 다 쓴 문장을 영어로 되옮겨 낱말 단위로 맞아떨어지면 다시 씁니다.
- 제목은 `설치 방법`, `사용 방법`, `재설치`, `기여 방법`처럼 업무 문서식 명사구로 씁니다. 동사에 `-기`를 붙인 꼴, `-는 법`, `-ㄴ 것`, `-ㄹ 것`, `-ㄹ 때`, `-ㄴ 일`, `-ㄹ 일`처럼 동사를 명사처럼 쓴 꼴로 끝내지 않습니다. `Quick start`, `Contributing` 같은 영어 문서의 관례 제목도 낱말 단위로 옮기지 않습니다. README, 문서, 블로그 글, 보고서, PR과 issue에 올리는 글, 답변에 모두 적용합니다. `korean-writer` agent에게 넘기는 메모에 제목을 정해 넣을 때도 같습니다. 자세한 규칙은 `skill/korean-rewrite/references/wording.md`의 '제목' 절에 있습니다.
- 알고 있는 사실을 한 문장에 모두 이어 붙이지 않습니다. 직접 이유가 아니거나 독자가 모르는 중간 단계를 뺀 사실을 `~으므로`로 잇지 않습니다. 서로 관계없는 사실은 `~고`, `~며`로 잇지 않고 문장을 나눕니다. 독자가 모르는 내부 용어는 처음 나올 때 설명합니다. 측정 결과는 결과 수치 앞에 측정 조건을 쓰고 결과를 해석하는 데 필요한 단서를 그 수치 앞이나 바로 옆에 둡니다. 자세한 규칙은 `skill/korean-rewrite/references/wording.md`의 '문장' 절과 `skill/korean-rewrite/references/genres.md`의 '측정 결과 보고서' 절에 있습니다.
- 개발자가 읽는 글에서는 IT와 공학 용어를 영어 원어로 씁니다(commit, repository, branch, merge, deploy, test, server, directory, shell, hook, skill). 음차(`커밋`, `머지`)와 번역어(`저장소`, `병합`, `배포`)를 모두 쓰지 않습니다. 일반 어휘(확인, 설정, 알림, 경로)와 완전히 정착한 말(파일, 프로젝트, 버전, 데이터, 메시지)은 한국어로 씁니다. 문장, 제목, 목록 항목, 표 칸이 영어 낱말로 시작하면 `Commit하기 전에`처럼 첫 글자를 대문자로 씁니다. 달러 금액은 `$0.095`처럼 씁니다. 웹 페이지와 이용자 공지처럼 일반 독자가 읽는 글에서는 개발 용어를 풀어 쓰고 사전에 오른 외래어를 한글로 적습니다. 표기 원칙은 skill의 '용어 표기' 절에, 용어 목록은 `skill/korean-rewrite/references/wording.md`의 'IT 용어 목록' 절에, 검사기가 쓰는 IT 용어 표는 `docs/rules.md`에 있습니다.
- `영어식 표현` 대신 `번역투`라고 쓰고 합니다체나 해요체를 가리킬 때는 `어투` 대신 `말투`라고 씁니다.
- 답변과 문서 산문에 가운뎃점, 줄표, en dash, emoji를 쓰지 않습니다. 이름표나 문장 뒤에 콜론도 쓰지 않습니다. `검증: 통과`는 `검증을 통과하였습니다`처럼 문장으로 씁니다. `일시`, `장소`처럼 뒤에 값만 적을 때 콜론을 붙여도 되는 이름표는 `docs/rules.md`의 `colon-exempt`에 있습니다.

## 검사와 규칙

- Claude Code hook은 파일, commit 메시지, PR과 issue에 올리는 글을 저장하거나 올리기 전에 검사합니다. 답변은 화면에 표시되기 전에 `plugin/korean-answer/`의 답변 확인 mod가 문단마다 확인합니다. 이 mod가 동작하지 않는 session에서는 답변이 표시된 뒤에 Stop hook이 검사합니다. 답변 확인 방식은 규칙 문서의 `answer-gate`로 정합니다. 다른 agent에서는 hook과 mod가 실행되지 않으므로 일을 마치기 전에 `node scripts/check-korean.mjs --file <경로>`나 `--stdin`으로 한국어를 확인합니다. Git의 `commit-msg` hook은 `npm run doctor -- --install-commit-hook`으로 설치하면 어느 agent로 commit하든 실행됩니다.
- 검사 규칙과 그중 무엇을 차단할지는 `docs/rules.md`에서 정합니다. 정책 값을 코드에 숨기지 않습니다.
- 뜻이 하나로 정해진 낱말은 코드가 자동으로 변경합니다. 파일에도 적용할 규칙은 `auto-replace-rules`에, 답변, commit 메시지, PR과 issue에 올리는 글에만 적용할 규칙은 `message-replace-rules`에 추가합니다. 함께 쓴 말에 따라 대신 쓸 표현이 달라지는 낱말은 `work-expression-contexts`에 그 말과 함께 적습니다. 함께 쓴 말로도 뜻을 정할 수 없는 낱말은 자동으로 변경하지 않고 경고로만 알립니다. Commit 메시지의 문장 끝은 `commit-ending`으로 정합니다.
- Hook은 오류만 차단하고 답변을 다시 쓰라는 요구는 한 번만 합니다.
- 동작을 변경하면 회귀 test를 추가하고 `npm run gate`를 통과시킵니다. 회귀 test에는 검사기가 잡으면 안 되는 문장도 넣습니다.

## 설치와 release

자동 업데이트를 사용하는 프로젝트에는 새 release가 자동으로 설치됩니다. 따라서 tag를 push하면 사용자가 확인하지 않아도 이런 프로젝트에 모두 적용됩니다.

- Release하기 전에 GitHub Actions의 gate를 통과시키고, release한 뒤 임시 프로젝트에서 설치와 업데이트를 확인합니다.
- Tag 이름은 `package.json`의 `version` 앞에 `v`를 붙인 값과 같아야 합니다. `SessionStart` hook은 `v1.2.3` 형식의 tag 가운데 버전이 가장 높은 tag를 최신 release로 보며, tag와 `version`의 버전이 다르면 그 release를 설치하지 않습니다.
- 프로젝트마다 commit된 `SessionStart` hook 명령(`scripts/lib/setup.mjs`의 `SESSION_START_COMMAND`)은 새 release가 나와도 변경되지 않습니다. 따라서 이 명령이 사용하는 `scripts/hooks/sessionstart.mjs`의 위치와 `~/.cache/korean-rewrite/current`의 형식은 변경하지 않습니다.
- 새 release를 사용해도 되는지는 각 컴퓨터에 있는 이전 버전의 `scripts/lib/update.mjs`가 확인합니다. 확인에 실패하면 새 release가 설치되지 않습니다. 따라서 이 코드가 사용하는 `scripts/check-korean.mjs --self-check`, `scripts/lib/update.mjs`의 위치, `.korean-style/version`의 형식은 변경하지 않습니다. 이 코드는 `scripts/hooks/`의 script를 모두 import해 오류가 없는지도 확인합니다. 따라서 이 script는 import만 했을 때는 실행되지 않도록 `isEntryPoint`를 확인하게 작성합니다.
- 자동 업데이트는 프로젝트의 `.claude/settings.json`, `.gitignore`, `.worktreeinclude`, `.korean-style/rules.md`를 변경하지 않습니다. Hook을 추가하거나 새 위치에 파일을 설치하는 release는 설치 명령을 다시 실행해야 변경 사항이 모두 적용됩니다. 따라서 release note에 설치 명령을 다시 실행해야 한다고 적습니다.
- 기본 규칙을 그대로 쓰는 프로젝트에는 `.korean-style/rules.md`가 없고, 검사기는 함께 설치된 `.korean-style/docs/defaults.md`를 읽습니다. 설치 script와 안내문은 `rules.md`가 없는 프로젝트에도 맞게 작성합니다.

## 문서와 측정

- 동작에 영향을 주는 파일(`scripts/`, `skill/`, `agents/`, `output-styles/`, `plugin/`, `package.json`, `test/fixtures/eval/`, `docs/rules.md`의 규칙 블록)을 변경했으면 같은 commit에서 `README.md`, `docs/`의 문서, `CLAUDE.md`, `.claude/agents/korean-reviewer.md`의 설명도 수정합니다. 변경된 동작을 설명하는 곳을 찾아 지금 동작과 맞는지 확인하고, 맞지 않으면 수정합니다. `npm run gate`가 실행하는 `test/docs.test.mjs`는 규칙 키, 규칙 이름, 설치 option, 설치되는 파일, 평가 입력 파일, hook script, npm 명령이 문서에 빠짐없이 적혀 있는지만 확인하며 설명 문장이 맞는지는 확인하지 못합니다. Claude Code에서는 Claude가 요청을 마칠 때 `.claude/hooks/docs-sync.mjs` Stop hook이 실행됩니다. 이 hook은 아직 push하지 않은 변경에 동작에 영향을 주는 파일이 있으면 문서를 확인하라고 한 번 요구하고 같은 변경에는 다시 요구하지 않습니다. 그러나 다른 agent에서는 이 Stop hook이 실행되지 않으므로 일을 마치기 전에 위 문서를 직접 확인합니다.
- README와 예시 문서에는 측정한 결과만 씁니다. 숫자는 `npm run eval -- --summary`로 다시 집계할 수 있어야 하고 인용한 답변은 저장된 답변과 글자 하나 다르지 않아야 합니다. 사람이나 생성형 AI가 읽고 판단한 내용은 그 기준을 함께 적습니다.
- README와 문서에서 두 가지 답변을 비교할 때는 글로 나란히 놓지 않고 이미지로 만듭니다. 글로 나란히 놓으면 독자가 비교하기 어렵기 때문입니다. 이미지에는 무엇이 어떻게 달라졌는지와 왜 달라졌는지를 함께 보여 줍니다. 인용한 답변 원문은 앞 항목의 인용 규칙에 따라 이미지 아래의 `<details>` 블록에 글자 그대로 남깁니다. 이미지는 `npm run compare`로 만듭니다. 이 명령은 `scripts/render-compare.mjs`를 실행합니다. 이 명령에 필요한 option과 README의 비교 이미지를 만든 명령은 `docs/examples.md`의 '재실행 방법' 절에 있습니다. 비교 항목과 설명은 사람이나 생성형 AI가 판단한 내용이므로 이미지를 넣은 문서에 그 판단 기준을 함께 적습니다.
- 실제 model로 평가할 때는 `npm run eval -- --run`으로 답변을 받고 `npm run eval -- --judge <결과 directory>`로 판정 model에게 읽힙니다. 두 명령은 유료 API를 사용하므로 일반 test에 넣지 않습니다. 요청과 답변은 함께 놓고 검토합니다.
- 규칙을 수정할 때는 `test/fixtures/eval/business.json`으로 확인하고, `business-holdout.json`은 최종 측정에만 사용합니다. 최종 측정의 답변을 보고 규칙을 수정했으면 수정한 내용이 측정 결과에 반영되지 않았다는 사실을 README와 `docs/limits.md`에 씁니다.
- 필요 없는 파일과 설명은 줄이되 test, 근거, 실행할 수 있는 사용법은 남깁니다.
- 실행 결과, 보고서, 개인 메모, local 설정은 Git에 넣지 않습니다. 평가 입력과 회귀 test는 repository에 둡니다.
- 공개 repository입니다. 개인 설정, 비공개 프로젝트 이름, local 경로는 Git이 추적하는 파일에 넣지 않습니다.

## Commit

Commit 메시지와 release note도 문서와 같은 한국어 규칙을 따릅니다.

- Commit 제목은 짧은 명사구로 쓰고 본문은 목록 항목까지 `~함`, `~됨`, `~임`, `~음`으로 끝나는 문장으로 씁니다. Release note는 합니다체로 씁니다. 두 글 모두 서술어 없는 조각, 괄호 약식, 형식이 섞인 목록을 남기지 않습니다.
- Commit과 PR에 `Co-Authored-By: Claude`나 `Generated with [Claude Code]` 같은 생성 표시를 넣지 않습니다.
- 한국어 산문(문서, 메시지, 주석, test 제목, release note)을 새로 쓰거나 수정했으면 commit하기 전에 `korean-reviewer` agent로 diff와 commit 메시지를 검토합니다. 지적은 모두 반영합니다. `.claude/agents`를 쓰지 못하는 agent는 `.claude/agents/korean-reviewer.md`의 점검 목록으로 직접 검토합니다.

설치 script는 `scripts/install.mjs`, 자동 업데이트 코드는 `scripts/lib/update.mjs`, 검사기 코드는 `scripts/lib/`, hook은 `scripts/hooks/`, 답변 확인 mod는 `plugin/korean-answer/`에 있습니다.
사용법은 `README.md`와 `docs/usage.md`에, 제약은 `docs/limits.md`에 있습니다. 평가 입력은 `test/fixtures/eval/`에 두고 결과는 `.eval/`에만 둡니다.
