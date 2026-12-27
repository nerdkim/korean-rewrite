# 설치와 사용

## 설치

Node.js 20 이상과 npm, Git, Claude Code가 필요합니다. 명령은 macOS, Linux, WSL의 shell에서 실행해야 합니다. 설치할 npm package는 없습니다.

새 프로젝트라면 먼저 directory를 만듭니다. Git을 사용한다면 그 directory에서 `git init`부터 실행합니다. 프로젝트 root directory에 `.git`이 없으면 설치 script는 `.gitignore`와 `.worktreeinclude`에 항목을 추가하지 않고 `commit-msg` hook도 설치하지 않습니다.

이 도구를 사용할 프로젝트에서 Claude Code를 열고 다음과 같이 요청하면 Claude가 repository를 읽고 설치합니다.

> https://github.com/nerdkim/korean-rewrite repository를 읽고 이 프로젝트에 설치해 주십시오.

직접 설치하려면 프로젝트 root directory에서 다음 명령을 실행합니다.

```sh
npx -y github:nerdkim/korean-rewrite --target . --activate
node .korean-style/scripts/doctor.mjs
```

npx를 사용할 수 없으면 repository를 내려받아 설치 script를 직접 실행합니다.

```sh
git clone --depth 1 https://github.com/nerdkim/korean-rewrite.git /tmp/korean-rewrite
node /tmp/korean-rewrite/scripts/install.mjs --target "$PWD" --activate
```

설치한 뒤에는 Claude Code를 재시작해야 합니다. Skill, hook, mod는 새 session부터 적용됩니다.

### 설치 option

| Option | 설명 |
| --- | --- |
| `--target <경로>` | 이 도구를 설치할 프로젝트의 root directory입니다. 반드시 지정해야 합니다. |
| `--activate` | 프로젝트 설정의 output style을 `korean-style`로 변경합니다. 이 option을 주지 않으면 이미 선택한 output style은 그대로 두고 선택한 것이 없을 때만 `korean-style`을 선택합니다. |
| `--register <말투>` | Claude가 사용할 말투입니다. `합니다체`(기본값), `해요체`, `혼용` 가운데 하나를 선택합니다. |
| `--dry-run` | 파일을 쓰지 않습니다. 규칙을 새 기본값으로 교체할지, 어떤 말투를 사용할지, `commit-msg` hook을 어디에 둘지 미리 보여 줍니다. |
| `--force` | 직접 수정한 규칙 문서를 새 기본 규칙으로 교체합니다. 교체하기 전에 원래 규칙을 backup합니다. |

`--register`에 `혼용`을 주면 검사기는 합니다체와 해요체를 모두 허용합니다. 그러나 skill과 output style에는 글 하나 안에서는 처음 쓴 말투를 끝까지 유지하라는 지시가 들어 있습니다. 0.3.0까지 쓰던 이름인 `다나까체`를 주면 `합니다체`를 선택한 것과 동일합니다.

### 설치되는 파일

| 경로 | 내용 | Git |
| --- | --- | --- |
| `.korean-style/rules.md` | 규칙 문서 | Commit |
| `.korean-style/defaults.sha256` | 규칙을 직접 수정했는지 확인하는 데 쓰는 값 | Commit |
| `.korean-style/scripts/` | 검사기, hook, doctor, gate | 제외 |
| `.korean-style/docs/` | 기본 규칙 사본과 제약 문서 | 제외 |
| `.korean-style/LICENSE` | 이 도구의 라이선스 문서 | 제외 |
| `.claude/skills/korean-rewrite/SKILL.md` | 한국어 작성 skill | 제외 |
| `.claude/skills/korean-rewrite/references/` | 한국어 작성 skill의 참고 파일 | 제외 |
| `.claude/skills/korean-style/SKILL.md` | 검사 규칙 skill | 제외 |
| `.claude/skills/korean-answer/` | 답변을 표시하기 전에 확인하는 mod | 제외 |
| `.claude/output-styles/korean-style.md` | Output style | 제외 |
| `.claude/agents/korean-writer.md` | 한글이 많은 글을 쓰는 작성 agent | 제외 |
| `.claude/settings.json` | Hook 다섯 개, `outputStyle`, `attribution`, `env` 설정 | Commit |
| `.gitignore` | 위에서 제외로 표시한 항목 | Commit |
| `.worktreeinclude` | `claude --worktree`로 만든 worktree에 복사할 제외 항목 | Commit |
| `.git/hooks/commit-msg` | Commit 메시지 검사 | 해당 없음 |

제외로 표시한 파일은 설치할 때마다 새로 만듭니다. 따라서 repository를 clone한 팀원도 설치 명령을 한 번 실행해야 합니다.
설치 명령을 실행하기 전에는 hook이 검사하지 않습니다. 그 대신 사용자가 prompt를 보낼 때마다 hook이 Claude에게 안내를 남깁니다. Claude는 이 안내에 따라 사용자에게 설치 명령을 다시 실행해 달라고 알립니다.
`claude --worktree`로 worktree를 만들면 Claude Code가 `.worktreeinclude`에 적힌 제외 파일을 복사합니다. 따라서 그 worktree에서는 설치 명령을 다시 실행하지 않아도 됩니다. `git worktree add`로 만든 worktree에서는 설치 명령을 다시 실행해야 합니다.

설치 script는 `.claude/settings.json`에 hook 다섯 개를 추가하고 작성 agent를 만듭니다. 답변을 표시하기 전에 확인하는 mod도 만듭니다. Mod는 Claude Code의 화면과 동작을 변경하는 plugin입니다. 같은 이름의 agent나 plugin이 이미 있고 이 도구가 설치한 것이 아니면 설치 script는 덮어쓰지 않고 중단합니다. `attribution`에 `commit`이나 `pr` 값이 없으면 빈 값을 넣어 Claude Code가 `Co-Authored-By: Claude` 줄과 `Generated with [Claude Code]` 줄을 붙이지 않게 합니다. `env`에 `CLAUDE_CODE_THINKING_DISPLAY_UPDATES` 값이 없으면 `0`을 넣어 server가 요약한 진행 보고가 화면에 나오지 않게 합니다. 설치 script는 `attribution`과 `env`에서 프로젝트가 이미 정해 둔 값을 변경하지 않습니다. `outputStyle`은 위 `--activate` 설명에 따라 변경합니다.
기존 `CLAUDE.md`, 다른 hook, 권한, MCP 설정, 다른 output style 파일, 사용자 전역 설정, `.claude/settings.local.json`은 변경하지 않습니다.
설정 파일이 손상되었거나 설치 경로에 symlink가 있으면 아무것도 덮어쓰지 않고 중단합니다. 처음 설치할 때 skill이나 output style 파일을 둘 경로에 같은 이름의 파일이 있어도 중단합니다.

## 사용 방법

Claude Code를 재시작한 뒤에는 따로 할 일이 없습니다. Claude는 session에서 처음 한국어를 쓰기 전에 skill을 한 번 호출합니다. Hook은 Claude가 쓴 글을 검사합니다.
Skill을 직접 호출하려면 메시지 맨 앞에 `/`와 skill 이름을 입력합니다.

| Skill | 사용하는 경우 | 예 |
| --- | --- | --- |
| `korean-rewrite` | 한국어 글을 쓰거나 다듬을 때, 영어 문서를 한국어로 옮길 때 | `/korean-rewrite docs/guide.md를 자연스러운 한국어로 다듬어 주십시오` |
| `korean-style` | 검사 규칙을 확인하거나 표현이 어색한 이유를 찾을 때 | `/korean-style README.md에서 어색한 표현을 찾아 주십시오` |

### Hook과 mod의 역할

| 시점 | 보는 글 | 하는 일 |
| --- | --- | --- |
| 사용자가 prompt를 보낼 때 | 없음 | 한국어를 쓰기 전에 skill을 호출하고 처음부터 한국어로 생각하라고 Claude에게 알립니다. 이 session에서 skill을 이미 호출했으면 다시 호출하지 말라고 알립니다. |
| Claude Code가 도구를 실행하기 직전 | 파일에 쓸 내용, 사용자에게 하는 질문, 승인받을 계획, 사용자에게 보내는 파일 설명, subagent prompt, `git commit` 메시지, `gh pr`과 `gh issue`로 올리는 제목과 설명 | 정해진 낱말을 변경한 뒤 검사합니다. 다만, 계획과 subagent prompt는 낱말을 변경하지 않고 검사만 합니다. Auto mode에서는 질문과 파일 설명도 검사만 합니다. 오류가 있거나 skill을 호출하기 전에 한국어를 쓰면 실행을 차단하고 이유를 알려 줍니다. 파일 내용, commit 메시지, PR과 issue에 올리는 글은 한 번에 쓰는 한글이 200자 이상인데 작성 agent에게 맡기지 않았을 때도 차단합니다. 소스 파일에서는 주석의 한글만 계산에 넣습니다. |
| 답변을 화면에 표시하기 직전 | 답변의 문단 | 정해진 낱말을 변경하고, 검사기가 문제를 찾은 문단만 Claude에게 수정하게 한 뒤 표시합니다. 이 작업은 hook이 아니라 mod가 합니다. |
| Claude Code가 답변을 마칠 때 | 최종 답변 | Skill을 호출하지 않았거나 오류가 있으면 한 번 다시 쓰게 합니다. 답변도 작성 agent에게 맡기도록 규칙을 변경했으면 맡기지 않은 긴 답변도 다시 쓰게 합니다. |
| Claude Code가 답변을 마치거나 subagent가 끝날 때 | 이번 요청에서 쓴 한국어 가운데 파일에 새로 쓴 줄, commit 메시지, PR과 issue에 올린 글, 답변 | 검토 hook이 background에서 이 글을 검토 model에게 따로 보내 다시 읽게 합니다. |
| Git이 commit할 때(`commit-msg` hook) | Commit 메시지 | 정해진 낱말을 변경하고, 오류가 있으면 commit을 중단합니다. |

Subagent prompt는 영어로 써도 되므로 hook은 skill을 요구하지 않고 오류만 검사합니다. 한글이 20자보다 적은 글에도 skill을 요구하지 않습니다. 이 기준을 변경하려면 규칙 문서의 `writing-skill-min-hangul` 값을 수정합니다.

이미 있는 파일을 편집할 때 hook은 이번 편집으로 새로 발생한 오류만 차단합니다. 파일에 쓸 내용에 오류가 없고 경고만 있으면 쓰기를 차단하지 않습니다. 다만, 이번 편집으로 변경된 문단에서 `review-rules`에 든 규칙의 경고가 새로 나오면 hook이 Claude에게 알려 다시 살펴보게 합니다. `review-rules`는 규칙 문서의 키입니다. 경고 규칙 가운데 hook이 Claude에게 알릴 규칙을 이 키에 적습니다. 기본값에는 번역투와 읽기 어려운 구성을 찾는 규칙을 비롯한 경고 규칙 17개가 들어 있습니다.

Hook과 mod의 동작 가운데 알아 둘 점은 다음과 같습니다.

- Claude가 shell 명령으로 검사 대상 파일에 쓰려 하면 hook은 쓸 내용을 미리 볼 수 없으므로 그 명령을 차단하고 Write나 Edit 도구로 다시 쓰라고 안내합니다.
- 답변은 낱말 단위가 아니라 문단 단위로 표시됩니다. 쓰는 대로 표시하려면 `.korean-style/rules.md`의 `answer-gate` 값을 `off`로 변경해야 합니다.
- 답변을 다른 말투로 받으려면 요청에 `해요체로 써 줘`처럼 적습니다. 이 요청과 그다음 요청 네 개까지는 답변의 말투를 검사하지 않습니다.
- Mod가 동작하지 않는 환경에서는 Stop hook만 답변을 검사합니다. 이 hook은 답변이 표시된 뒤에 실행되므로 다시 쓴 답변이 원래 답변 아래에 표시됩니다.
- Hook이나 mod를 실행하는 도중 예외가 발생하면 작업은 그대로 계속됩니다.

검토 model은 번역투, 글의 상황에 맞지 않는 단어, 필요 없는 내용, IT 용어의 한글 음차와 번역어를 찾습니다. 찾는 표현의 목록은 [동작 원리](how-it-works.md#요청을-마친-뒤-검토-model이-다시-읽게-하는-방식)에 있습니다.

Subagent가 끝날 때 검토 hook은 그 subagent가 쓴 파일, commit 메시지, PR과 issue에 올린 글만 검토 model에게 보냅니다. Subagent가 쓴 진행 보고와 마지막 보고는 보내지 않습니다.

검토 hook은 background에서 실행되므로 답변이 늦어지지 않습니다. 검토 model을 호출할 때마다 Claude Code 계정의 사용량이 증가합니다.

검토 model의 지적을 처리하는 방식은 글 종류마다 다릅니다. 파일, commit 메시지, PR과 issue에 올린 글에 대한 지적은 Claude Code가 Claude에게 전달합니다. Claude는 이 지적을 다음과 같이 처리합니다.

- 파일은 지적이 맞고 수정해도 뜻이 달라지지 않을 때만 수정합니다.
- Commit 메시지는 push하기 전에만 수정합니다.
- PR과 issue에 올린 글은 수정하지 않고 지적만 사용자에게 알립니다.

답변에 대한 지적은 다음 요청에서 hook이 Claude에게만 알립니다.

Skill을 요구하는 조건과 내부 동작은 [동작 원리](how-it-works.md)에 있습니다.

### 검사기 CLI

```sh
node .korean-style/scripts/check-korean.mjs --text '확인했습니다.'
node .korean-style/scripts/check-korean.mjs --file docs/guide.md
node .korean-style/scripts/check-korean.mjs --file docs/guide.md --fix
node .korean-style/scripts/check-korean.mjs --bot --text '제가 확인했습니다.'
node .korean-style/scripts/check-korean.mjs --all
node .korean-style/scripts/check-korean.mjs --explain translationese
```

`--stdin`을 주면 검사기가 표준 입력을 검사합니다. 글의 종류는 `--target chat|doc|comment|commit`으로 지정합니다. 설치 script의 `--target <경로>`와는 다른 option입니다. `--text`나 `--stdin`으로 검사할 때 `--target`을 주지 않으면 글의 종류를 답변(`chat`)으로 보고 검사합니다. `comment`는 파일 확장자를 보고 주석을 찾으므로 `--file`과 함께 줄 때만 검사합니다. `--bot`은 검사하는 글이 bot이 사람에게 보내는 글임을 알리는 option입니다. 이 option을 주면 bot이 자기 자신을 `제가`, `저희`처럼 부른 곳을 `self-reference` 오류로 잡습니다. `--text`, `--stdin`, `--file`로 검사할 때 적용되고 `--all`에는 적용되지 않습니다. Claude Code가 사용자에게 쓰는 답변에서는 `제가`가 자연스러운 표현입니다. 그래서 이 규칙은 기본으로 꺼져 있습니다. 이 도구의 hook도 bot 표시를 넘기지 않으므로 Claude Code의 답변, 파일, commit 메시지 검사에는 이 규칙이 적용되지 않습니다. 키와 찾는 방식은 [검사 규칙](rules.md#bot이-자신을-부르는-1인칭-표현)에 있습니다.
`--all`은 프로젝트의 문서와 소스 파일의 주석을 모두 검사합니다. 다만, Git이 무시하는 파일과 `.github`처럼 점으로 시작하는 directory는 검사하지 않습니다. 규칙 문서의 `sweep-skip-dirs`에 적은 directory와 `skip-globs`에 적은 경로도 검사하지 않습니다.
오류가 있으면 종료 코드 1로, 사용법이 틀리면 2로 끝납니다. 규칙 문서를 읽지 못하면 위반이 없어도 1로 끝납니다. 경고만 있으면 0으로 끝나고 `--strict`를 주면 경고만 있어도 1로 끝납니다.
`--fix`를 추가하면 규칙 문서에 정한 낱말을 변경합니다. `--file`과 함께 쓰면 파일을 수정해 저장합니다. `--stdin`이나 `--text`와 함께 쓰면 변경한 글은 표준 출력으로, 검사 결과는 표준 오류로 내보냅니다. `--all`과 함께 쓰면 검사하지 않고 종료 코드 2로 끝납니다. 변경하는 낱말은 [검사 규칙](rules.md#낱말-자동-치환)에 있습니다. `--fix`가 없으면 검사기는 파일을 수정하지 않습니다. 기존 문서에서 오류가 나와도 설치에 실패한 것은 아닙니다.

설치한 프로젝트에서 검사기와 규칙 문서를 확인하고 검사 대상 파일도 모두 검사하려면 다음 명령을 실행합니다.

```sh
node .korean-style/scripts/gate.mjs
```

이 script는 자체 검사 option, 검사기 자체 검사, 규칙 문서 검사, 전체 파일 검사의 네 단계를 차례로 실행합니다. 자체 검사 option 단계는 `check-korean.mjs`처럼 직접 실행하는 script의 코드에 `--self-check`가 들어 있는지 확인합니다. 검사기 자체 검사는 검사기에 든 예문을 기본 규칙으로 검사해 예문마다 정해 둔 결과가 나오는지 확인합니다. 규칙 문서 검사는 `.korean-style/rules.md`를 그 문서에 적힌 규칙으로 검사해 오류가 없는지 확인합니다. 전체 파일 검사는 `check-korean.mjs --all`과 같습니다.

Script는 단계마다 결과를 출력하고 마지막 줄에 `gate 통과`나 `gate 실패: 단계 1개`처럼 전체 결과를 출력합니다. 실패한 단계가 있으면 종료 코드 1로 끝납니다. 기존 문서에 오류가 남아 있으면 전체 파일 검사 단계가 실패합니다. 그래서 gate도 실패합니다.

이 도구의 repository에서는 설치 script 자체 검사 단계와 test 단계도 실행됩니다. 설치한 프로젝트에는 이 도구의 test 파일이 없으므로 script는 test를 건너뛴다는 안내만 출력합니다.

## 규칙 변경

`.korean-style/rules.md`의 `korean-style-rules` 블록을 수정합니다. 변경할 내용마다 수정할 키와 방법은 다음과 같습니다.

| 변경 내용 | 키 | 수정 방법 |
| --- | --- | --- |
| 차단하지 않고 경고만 할 규칙 지정 | `advisory-rules` | 규칙 이름을 추가합니다. |
| 답변 표시 전 확인 해제 | `answer-gate` | `off`를 적습니다. |
| 문단 수정 없이 낱말만 변경 | `answer-gate` | `replace`를 적습니다. |
| 팀 표기 자동 치환 | `required-spelling` | `홈페이지=웹사이트`처럼 적습니다. |
| 보고서에 쓰지 않을 일상어 추가 | `business-terms` | `배상할 돈=손해배상금`처럼 적습니다. |
| 함께 쓴 말에 따라 다르게 변경할 낱말 추가 | `work-expression-contexts` | `token>을 바꾸다=교체하다`처럼 적습니다. |
| 콜론을 붙여도 되는 이름표 추가 | `colon-exempt` | `일시`처럼 이름표만 적습니다. |
| Skill 요구 해제 | `writing-skill` | 값을 비웁니다. |
| 생성 표시 검사 해제 | `banned-attribution` | 값을 비웁니다. |
| 작성 agent 요구 해제 | `writer-agent` | 값을 비웁니다. |
| 작성 agent에게 맡길 글의 기준 길이 지정 | `writer-agent-min-hangul` | 한글 글자 수를 적습니다. |
| 작성 agent에게 답변 위임 | `writer-agent-answer-min-hangul` | 0보다 큰 수를 적습니다. |
| 검토 hook 비활성화 | `reviewer-model` | 값을 비웁니다. |
| 검토 model 변경 | `reviewer-model` | Model 이름을 적습니다. 기본값은 `sonnet`이고 `opus`나 `haiku`로 변경할 수 있습니다. |
| 답변 검토 제외 | `reviewer-answer-min-hangul` | `0`을 적습니다. |

`writer-agent`의 값을 비우면 UserPromptSubmit hook도 작성 agent를 안내하지 않습니다. `writer-agent-answer-min-hangul`을 0보다 크게 정하면 Claude가 한글이 그 수 이상인 답변마다 메모를 넘기고 돌려받은 글을 다시 출력합니다. 그래서 답변이 늦어집니다.

규칙 문서에 `reviewer-model` 키가 없으면 검토 hook이 기본값으로 검토합니다. 따라서 검토 hook을 끄려면 키를 추가하고 값을 비워야 합니다. `reviewer-answer-min-hangul`을 `0`으로 정하면 검토 hook은 파일, commit 메시지, PR과 issue에 올린 글만 검토 model에게 보냅니다.

검토 model은 Claude가 요청을 마친 뒤 그 요청에서 쓴 글을 다시 읽고 어색한 표현을 지적합니다. 잘못 지적하면 Claude가 자연스러운 문장까지 수정할 수 있습니다. 2026년 12월 23일에 자연스러운 예문 17개를 model마다 세 번씩 보내 측정했습니다. 51번 가운데 Haiku는 8번, Opus는 2번 잘못 지적했고 Sonnet은 한 번도 잘못 지적하지 않았습니다. 세 model의 비용과 측정 조건은 [검사 규칙](rules.md#검토-model별-측정-결과)에 있습니다.

개발자가 읽는 글에서 IT 용어를 영어 원어로 쓰는 표기는 업계 다수 관행이 아니라 이 도구가 정한 기본값입니다. 이 기본값의 근거는 [한국어 작성 원칙](writing.md)에 있습니다. 기본 규칙에서 검사기는 `banned-transliteration`에 적은 한글 음차를 오류로 잡습니다. `ambiguous-transliteration`에 적은 한글 음차와 `banned-translation`에 적은 번역어는 경고로 알립니다.
팀이 IT 용어를 영어 원어로 쓰지 않으려면 이 세 키의 값을 비웁니다. 기본 규칙은 한 키의 값을 여러 줄에 나눠 적었으므로 키마다 그 키로 시작하는 줄을 모두 삭제한 뒤 `banned-transliteration:`처럼 값이 빈 줄을 하나 적습니다. 한 줄만 비우면 다른 줄에 적은 낱말은 계속 잡습니다. 세 키를 비우면 검사기는 IT 용어의 한글 표기가 `loanword-spelling`에 적은 표기와 맞는지만 확인합니다. 예를 들어 `디렉터리`는 오류로 잡고 `디렉토리`로 수정하라고 알립니다. Claude가 파일, 답변, commit 메시지에 쓴 `디렉터리`는 hook과 mod가 `디렉토리`로 자동 변경합니다. 세 키를 비워도 skill, output style, 작성 agent 파일에 든 IT 용어를 영어 원어로 쓰라는 지시는 변경되지 않습니다. Claude가 한글 표기를 쓰게 하려면 프로젝트의 `CLAUDE.md`에 IT 용어를 한글로 적으라고 써야 합니다.
`푸시 알림`처럼 세 키에 적은 말이 들어 있어도 잡지 않을 구절은 `term-exempt`에 적습니다.

도구에 넘기는 글은 Claude가 도구를 호출할 때 입력에 쓰는 글입니다. 사용자에게 하는 질문, 승인받을 계획, 사용자에게 보내는 파일 설명, agent에게 주는 prompt가 여기에 듭니다. 검사기는 답변과 도구에 넘기는 글에서는 `banned-transliteration`에 적은 낱말도 경고로만 알립니다. 이런 글에서도 이 낱말을 오류로 보고하게 하려면 `chat-advisory-rules`에서 `transliteration`을 뺍니다.

이용자 공지, 웹 페이지, 앱 문구처럼 일반 독자가 읽는 글에서는 `페이지`, `브라우저`처럼 사전에 오른 외래어를 한글로 적습니다. 일반 독자가 읽는 파일에는 위 세 키로 정한 IT 용어 규칙, `business-term`, `colon`을 적용하지 않습니다. 다른 규칙은 그대로 적용합니다. 이런 파일은 다음 두 방법 가운데 하나로 지정합니다.

- 규칙 문서의 `general-reader-globs`에 `notices/**`처럼 경로 pattern을 적습니다. 형식은 `doc-globs`와 같습니다.
- 문서 파일 첫머리에 `<!-- korean-style: general-reader -->` 줄을 넣습니다. 이 줄은 문서 파일에만 쓸 수 있습니다.

검사기는 격식 있는 문어체에 맞지 않는 한자 관형사와 어려운 한자어(`hanja-words`), 구어 표현(`colloquial-words`), 다른 말로 수정할 낱말(`formal-words`)을 경고로만 알립니다. 세 경고는 각각 `hanja-words`, `colloquial-words`, `formal-words`의 값을 비우면 꺼집니다. `formal-words`의 기본값은 `날수=일수`이므로 `날수`를 쓴 글에는 `일수`로 수정하라는 경고가 나옵니다.

`때문입니다`처럼 이유를 밝히는 말로 끝난 문장 바로 다음 문장이 `그래서`로 시작할 때도 검사기는 경고로만 알립니다. 이유 문장이 근거와 결론 사이에 끼어 결론이 무엇을 근거로 하는지 흐려졌을 수 있다는 경고입니다. 이유를 밝히는 문장을 끝내는 말(기본값 `때문입니다`, `때문이다`, `때문이에요`, `때문이죠`)은 `reason-endings`에 적혀 있습니다. 그 문장 바로 다음 문장 첫머리에 오면 알릴 접속 부사(기본값 `그래서`)는 `result-adverbs`에 적혀 있습니다. `그래서` 경고는 `reason-endings`나 `result-adverbs`의 값을 비우면 꺼집니다.

검사기는 답변 끝에 습관처럼 붙인 인사와, 조건을 붙여 무엇을 해 주겠다고 제안하는 문장을 오류로 잡습니다. `도움이 되었기를 바랍니다` 같은 인사는 `filler` 규칙이 잡습니다. `원하시면 ~해 드리겠습니다` 같은 제안은 `offer` 규칙이 잡습니다. 두 규칙은 최종 답변에만 적용하고 도구에 넘기는 글, 코드 블록, 따옴표 안은 보지 않습니다. `offer`는 답변의 마지막 문단만 봅니다. 두 규칙에 걸린 표현은 오류이므로 mod가 표시하기 전에 수정하게 하고, mod가 동작하지 않으면 Stop hook이 한 번 다시 쓰게 합니다. `filler`를 끄려면 `filler-phrases` 두 줄의 값을 모두 비웁니다. `offer`를 끄려면 `offer-conditions`나 `offer-endings`의 값을 비웁니다. 오류 대신 경고로만 알리게 하려면 `advisory-rules`에 규칙 이름을 추가합니다.

검사기는 이름표나 문장 뒤에 붙인 콜론을 `colon` 오류로 잡습니다. 따라서 `검증: 통과`는 `검증을 통과했습니다`처럼 문장으로 작성해야 합니다. 답변, commit 메시지, PR과 issue에 올리는 글에서 줄 끝의 콜론은 hook과 mod가 자동으로 변경하고, 줄 가운데의 콜론은 Claude가 문장으로 다시 작성합니다. 문서와 소스 주석의 콜론은 자동으로 변경하지 않으며, 콜론이 있으면 hook이 쓰기를 차단합니다. 다만, `일시: 1월 8일 14:00`처럼 값만 적는 이름표는 `colon-exempt`에 적으면 사용할 수 있습니다. 기본값에는 `일시`, `장소`, `문의` 같은 이름표 15개가 들어 있습니다. 콜론 검사를 끄려면 `colon-exempt`로 시작하는 줄을 삭제합니다. 오류 대신 경고로만 알리게 하려면 `advisory-rules`에 `colon`을 추가합니다.

검사기는 `오류`, `비용` 같은 낱말 뒤에 `나다`, `생기다`를 쓴 문장과 `견주다`, `나쁘다`, `나빠지다`를 쓴 문장을 `native-verb` 경고로 알립니다. 사건이나 현상이 일어난 일은 `발생하다`로, 둘을 맞대어 살피는 일은 `비교하다`로 쓰라는 경고입니다. 평가 결과는 `나빠지다`로 뭉뚱그리지 않고 `품질이 저하되다`처럼 무엇이 어떻게 달라졌는지 밝히라고 알립니다. `오류`, `비용` 같은 낱말은 `native-verb-subjects`에, 잡을 활용형은 `native-verbs`에 적혀 있습니다. `native-verbs` 다섯 줄의 값을 모두 비우면 이 경고가 꺼집니다. `native-verb-subjects`만 비우면 `견주다`, `나쁘다`, `나빠지다`만 잡습니다. `advisory-rules`에서 `native-verb`를 빼면 검사기가 이 표현을 오류로 잡습니다. 그러면 hook이 이런 표현이 든 파일 쓰기와 commit을 차단합니다. 답변은 mod가 표시하기 전에 수정하게 하고, mod가 동작하지 않으면 Stop hook이 한 번 다시 쓰게 합니다.

각 키의 뜻은 [검사 규칙](rules.md)에 있습니다. 규칙을 수정한 뒤에는 잡아야 할 문장과 통과해야 할 문장을 `--text`로 함께 확인합니다.

문서에 다른 사람이나 model이 쓴 글을 그대로 옮길 때는 그 글을 `<!-- korean-style-quote -->` 줄과 `<!-- /korean-style-quote -->` 줄 사이에 넣습니다. 검사기는 문서에서 이 구간을 검사하지 않습니다. 답변과 commit 메시지에서는 이 구간도 검사합니다.

## 재설치와 팀 공유

재설치하려면 같은 설치 명령을 다시 실행합니다. `git clone`으로 설치했다면 `/tmp/korean-rewrite` directory를 삭제한 뒤 `git clone`부터 다시 실행합니다.

재설치하면 변경되는 항목은 다음과 같습니다.

- 검사기, hook script, mod, skill, output style, 작성 agent가 최신 버전으로 변경됩니다.
- 규칙 문서를 수정하지 않았다면 새 기본 규칙이 적용됩니다.
- 설치 script는 `.claude/settings.json`에서 이 도구가 등록한 hook 항목만 새 항목으로 교체합니다. 그래서 hook은 중복으로 등록되지 않습니다.

재설치해도 그대로 남는 항목은 다음과 같습니다.

- `--register`를 주지 않으면 현재 사용하는 말투가 그대로 유지됩니다.
- 직접 수정한 규칙 문서와 수정했는지 확인할 수 없는 예전 규칙 문서는 변경되지 않습니다. 이런 규칙 문서에는 새 기본 규칙에서 추가한 키와 값이 들어가지 않습니다.

직접 수정한 규칙 문서나 예전 규칙 문서도 새 기본 규칙으로 교체하려면 `--force`를 붙입니다. 원래 규칙은 `.korean-style/rules.backup-*.md`에 backup되므로 필요한 내용을 옮겨 올 수 있습니다.

새 기본 규칙에서는 검사기가 `banned-transliteration`에 적은 한글 음차를 문서에서 오류로 잡습니다. 0.4.1까지의 기본 규칙은 이 표기를 검사하지 않았으므로 기존 문서에는 `커밋`, `서버` 같은 표기가 남아 있을 수 있습니다. 재설치해도 기존 문서는 변경되지 않습니다. Hook은 파일을 편집할 때 이번 편집으로 새로 발생한 오류만 차단하므로 예전 표기가 남은 기존 문서도 편집할 수 있습니다. 새로 쓰는 문장만 새 규칙에 맞추면 됩니다. 기존 문서를 한 번에 새 규칙에 맞추려면 `node .korean-style/scripts/check-korean.mjs --all`로 수정할 위치를 확인합니다.

규칙 문서(`.korean-style/rules.md`)는 repository에 commit하는 파일입니다. Repository를 clone한 팀원이 설치 명령을 한 번 실행하면 같은 규칙이 적용됩니다. 다만, 검사기, hook script, mod는 Git에서 제외되므로 팀원은 각자 설치한 버전을 씁니다. 따라서 새 기본 규칙이 든 규칙 문서를 commit했으면 다른 팀원도 모두 재설치해야 합니다. 재설치하지 않은 팀원의 검사기가 어떻게 동작하는지는 [제약](limits.md#팀원이-설치한-검사기-버전)에 있습니다.

아직 0.3.0을 사용하는 팀원이 있으면 `--register` 없이 재설치합니다. 그러면 규칙 문서의 `다나까체`가 그대로 유지됩니다. 새 검사기와 0.3.0 검사기는 모두 이 이름을 읽습니다.

Git worktree와 `core.hooksPath`도 지원합니다. 여러 worktree가 `commit-msg` hook 하나를 함께 사용하더라도 hook은 현재 commit하는 worktree의 규칙을 따릅니다.
다른 `commit-msg` hook이 이미 있으면 설치 script는 그 hook을 덮어쓰지 않습니다. 이때 사람이 직접 하거나 다른 프로그램으로 하는 commit도 검사하려면 기존 hook에 다음 줄을 추가합니다.

```sh
node .korean-style/scripts/hooks/commit-msg.mjs "$1" || exit $?
```

Git repository가 아닌 프로젝트에 설치해도 Claude Code hook은 동작합니다. 나중에 `git init`을 실행하고 재설치하면 설치 script가 `.gitignore`와 `.worktreeinclude`에 항목을 추가하고 `commit-msg` hook도 설치합니다.

## 제거

1. `.korean-style/`, `.claude/skills/korean-style/`, `.claude/skills/korean-rewrite/`, `.claude/skills/korean-answer/`, `.claude/output-styles/korean-style.md`, `.claude/agents/korean-writer.md`를 삭제합니다.
2. `.claude/settings.json`에서 명령에 `.korean-style/scripts/hooks/`가 들어 있는 hook 항목을 삭제합니다. UserPromptSubmit, PreToolUse, Stop의 hook 항목과 함께 Stop과 SubagentStop에 등록된 검토 hook(`review.mjs`) 항목도 삭제합니다. `"outputStyle": "korean-style"`도 삭제합니다. `attribution` 항목과 `env`의 `CLAUDE_CODE_THINKING_DISPLAY_UPDATES` 항목은 이 도구가 넣었으면 삭제합니다.
3. `.gitignore`와 `.worktreeinclude`에서 `# korean-style`로 시작하는 줄과 다음 여덟 줄을 삭제합니다. 이전 버전에서 재설치한 프로젝트에서는 일부 줄이 파일 끝에 있을 수 있습니다.

   ```text
   .korean-style/*
   !.korean-style/rules.md
   !.korean-style/defaults.sha256
   .claude/skills/korean-style/
   .claude/skills/korean-rewrite/
   .claude/skills/korean-answer/
   .claude/output-styles/korean-style.md
   .claude/agents/korean-writer.md
   ```

4. `git rev-parse --git-path hooks/commit-msg`가 가리키는 파일에 `korean-style commit hook`이 들어 있는 줄이 있으면 그 파일을 삭제합니다. 기존 hook에 검사기 호출을 직접 추가했다면 그 줄도 삭제합니다.

## 문제 해결

먼저 `node .korean-style/scripts/doctor.mjs`로 설치 상태를 확인합니다. 실패한 항목이 있으면 종료 코드 1로 끝납니다.

### Skill, output style, hook 미적용

Claude Code를 재시작했는지 확인합니다. 그다음 `.claude/settings.local.json`의 `outputStyle`과 `disableAllHooks`를 확인합니다. Worktree에서는 main worktree의 local 설정도 확인합니다. 어느 설정이 우선하는지는 Claude Code 문서의 [설정 우선순위](https://code.claude.com/docs/en/settings#settings-precedence)에 나와 있습니다.

### Mod 미적용

답변의 표현이 수정되지 않고 쓰는 대로 표시되면 `doctor`로 mod의 설치 상태와 Claude Code 버전을 확인합니다. 설정에 `disableAllHooks`가 켜져 있는지도 확인합니다. 처음 연 folder라면 Claude Code를 시작할 때 그 folder를 신뢰한다고 선택했는지 확인합니다. `claude -p`에서는 `--plugin-dir .claude/skills/korean-answer`를 지정해야 mod가 load됩니다.

### 조직 정책, session option, 사용자 전역 설정의 영향

`doctor`는 프로젝트 설정 파일과 local 설정 파일만 읽으므로 조직 정책, session option, 사용자 전역 설정이 적용됐는지는 확인하지 못합니다. 실제로 적용된 설정은 Claude Code의 `/status`로 확인합니다.

### `outputStyle` 항목 실패

`--activate` 없이 설치해 프로젝트에서 이미 고른 다른 output style을 그대로 두면 `doctor`가 `outputStyle` 항목을 실패로 표시하고 종료 코드 1로 끝납니다. 이때도 skill과 hook은 동작합니다. 그러나 이 도구의 output style에 든 말투와 기본 원칙은 적용되지 않습니다. 이 도구의 output style을 쓰려면 `--activate`를 붙여 다시 설치하거나 local 설정(`.claude/settings.local.json`)에서 `korean-style`을 고릅니다.

### `doctor`의 주의 항목

다른 `commit-msg` hook을 사용하거나, `commit-msg` hook이 없거나, commit해야 할 파일이 Git에서 빠져 있거나, 생성 표시나 진행 보고 요약이 켜져 있으면 `doctor`가 주의 항목으로 표시합니다. 원인마다 할 일은 다음과 같습니다.

- 다른 `commit-msg` hook이 이미 있으면 그 hook이 한국어 검사기를 호출하는지 직접 확인합니다. 호출하지 않으면 [재설치와 팀 공유](#재설치와-팀-공유) 절에 적은 줄을 기존 hook에 추가합니다.
- `commit-msg` hook이 없으면 `doctor`가 `--install-commit-hook`으로 설치할 수 있다고 출력합니다. `node .korean-style/scripts/doctor.mjs --install-commit-hook`을 실행해 hook을 설치합니다.
- `.korean-style/rules.md`, `.korean-style/defaults.sha256`, `.claude/settings.json` 가운데 Git에서 제외된 파일이 있으면 그 파일을 제외하는 ignore 규칙을 수정합니다. 그래야 팀과 이 파일을 공유할 수 있습니다.
- `.claude/settings.json`의 `attribution`에 `commit`이나 `pr` 값이 없으면 Claude Code가 생성 표시를 붙입니다. 설치 명령을 다시 실행하면 설치 script가 빈 문자열로 채웁니다.
- `attribution` 값에 생성 표시가 들어 있으면 Claude Code가 그 값을 commit 메시지나 PR 설명에 붙입니다. 설치 script는 프로젝트가 정해 둔 값을 변경하지 않습니다. 따라서 이때는 그 값을 직접 빈 문자열로 변경합니다.
- `env`에 `CLAUDE_CODE_THINKING_DISPLAY_UPDATES` 값이 없으면 server가 요약한 진행 보고가 화면에 나옵니다. 설치 명령을 다시 실행하면 설치 script가 `0`을 넣습니다.
- `env`의 `CLAUDE_CODE_THINKING_DISPLAY_UPDATES` 값이 요약을 끄는 값이 아니면 server가 요약한 진행 보고가 화면에 나옵니다. 설치 script는 프로젝트가 정해 둔 값을 변경하지 않습니다. 따라서 이때는 그 값을 직접 `0`으로 변경합니다.
- 그 외 주의 항목은 `doctor`가 함께 출력하는 설명을 따릅니다.

### 설치 중단

설정 파일이 손상됐거나 설치 경로에 같은 이름의 파일이나 symlink가 있으면 설치 script가 중단됩니다. 손상된 설정 파일은 수정하고, 같은 이름의 파일이나 symlink는 옮기거나 삭제한 뒤 재설치합니다.

## 다른 코딩 agent

Codex나 Gemini CLI에서는 skill, output style, 작성 agent, Claude Code hook과 mod가 동작하지 않습니다.
Commit 메시지 검사는 Git의 `commit-msg` hook에서 실행되므로 어느 프로그램으로 commit하든 적용됩니다.
다른 agent도 같은 기준을 따르게 하려면 `AGENTS.md`나 `GEMINI.md`에 지시를 적어 둡니다. 한국어를 쓰기 전에 `.claude/skills/korean-rewrite/SKILL.md`를 읽고 그 순서를 따르라고 적습니다.
