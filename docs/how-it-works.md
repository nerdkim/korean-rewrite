# 동작 원리

이 도구는 Claude가 한국어를 쓰기 전에 작성 규칙을 읽게 하고, 다 쓴 글은 저장하거나 표시하기 전에 검사합니다. 검사에서 오류를 찾으면 파일 쓰기, commit, PR과 issue 작성을 차단합니다. 답변은 문제가 있는 문단만 Claude에게 수정하게 한 뒤 표시합니다. 문맥에 따라 맞을 수도 있는 표현은 경고로 알리고 작업은 차단하지 않습니다.

검사기는 규칙 문서에 적힌 목록과 한도로 글을 검사하는 Node.js 프로그램입니다. Model을 호출하거나 network에 접속하지 않으므로 같은 글을 같은 규칙으로 검사하면 결과가 항상 같습니다. `writing-skill`처럼 이 문서에 나오는 설정 키와 기본값은 기본 규칙(`.korean-style/docs/defaults.md`)에 있습니다. 값을 변경하려면 이 파일을 복사해 프로젝트의 규칙 문서(`.korean-style/rules.md`)를 만들어야 합니다. 방법은 [설치와 사용](usage.md#규칙-변경)에 있습니다.

코드를 수정하려는 기여자에게 필요한 검사기의 처리 순서와 규칙 module은 마지막 두 절에 있습니다.

## 시점별 동작

| 시점 | 실행되는 script | 하는 일 | 문제 발견 시 처리 |
| --- | --- | --- | --- |
| Session 시작 | `sessionstart.mjs` | 이 도구를 설치하거나 업데이트합니다. | 실패해도 session은 그대로 시작합니다. |
| Prompt 전송 | `userprompt.mjs` | Claude에게 작성 절차를 안내합니다. | 글을 검사하지 않습니다. |
| 파일 쓰기, commit, PR과 issue 작성, 질문 직전 | `pretooluse.mjs` | 낱말을 변경하고 글을 검사합니다. | 실행을 차단하고 이유를 Claude에게 알립니다. |
| 답변의 문단 표시 직전 | 답변 확인 mod | 낱말을 변경하고 문단을 검사합니다. | 그 문단만 Claude에게 수정하게 합니다. |
| 답변 완료 | `stop.mjs` | 최종 답변을 검사합니다. | 답변을 한 번 다시 쓰게 합니다. |
| 답변이나 subagent 작업 완료 | `review.mjs` | 검토 model에게 글을 다시 읽게 합니다. | 수정할 표현을 Claude에게 알립니다. |
| `git commit` 실행 | `commit-msg.mjs` | 낱말과 문장 끝을 변경하고 commit 메시지를 검사합니다. | Commit을 중단합니다. |

답변 확인 mod는 답변을 표시하기 전에 확인하는 Claude Code plugin입니다. `commit-msg.mjs`는 Git이 실행하고 나머지는 Claude Code가 실행합니다. 따라서 Codex나 Gemini CLI로 작업할 때 자동으로 검사하는 글은 commit 메시지뿐입니다. 나머지 글을 검사하는 방법은 [설치와 사용](usage.md#다른-코딩-agent)에 있습니다.

Hook이나 mod를 실행하다 예외가 발생하면 글을 검사하지 않고 작업을 그대로 진행합니다. 다만, `commit-msg` hook이 검사 script를 불러오지 못하면 commit을 중단합니다. Hook이 연결됐는지는 `node .korean-style/scripts/doctor.mjs`로 확인합니다.

## 자동 설치와 업데이트

설치 명령은 `.claude/settings.json`의 `SessionStart`에 hook을 등록합니다. 이 파일을 commit하면 repository를 clone한 어느 컴퓨터에서든 Claude Code를 열 때 이 도구가 자동으로 설치되고, 새 release가 나오면 자동으로 업데이트됩니다. 새로 만든 Git worktree에서도 마찬가지입니다.

Hook은 다음 순서로 동작합니다.

1. 이 컴퓨터에 내려받아 둔 이 도구의 사본을 `~/.cache/korean-rewrite/<버전>/`에서 찾습니다. `XDG_CACHE_HOME`을 설정했으면 `$XDG_CACHE_HOME/korean-rewrite/<버전>/`에서 찾습니다. 한 컴퓨터의 모든 프로젝트가 이 사본을 함께 쓰며, 사용할 버전은 `~/.cache/korean-rewrite/current`에 적혀 있습니다.
2. 사본이 없으면 GitHub에서 최신 release를 내려받아 자체 검사를 실행합니다. 컴퓨터마다 처음 한 번만 필요한 단계이며 몇 초가 걸립니다.
3. 이 도구가 프로젝트에 설치되어 있지 않거나 설치된 버전이 사본의 버전보다 낮으면 사본의 파일을 프로젝트에 설치합니다. 같거나 더 높으면 아무것도 하지 않으므로 session 시작이 거의 늦어지지 않습니다.
4. 마지막으로 확인한 지 1시간이 지났으면 새 release가 있는지 background에서 확인합니다. Session은 이 확인을 기다리지 않습니다.

자체 검사는 내려받은 release를 빈 임시 프로젝트에 설치해 검사기가 정상으로 동작하는지와 hook script를 모두 오류 없이 불러올 수 있는지 확인하는 작업입니다. 새 release가 자체 검사를 통과하면 `current`에 적힌 버전을 새 버전으로 변경하고, 그 컴퓨터에서 다음에 시작하는 session부터 프로젝트에 설치합니다. 통과하지 못하면 이전 버전을 그대로 사용하고, 이전 버전이 없으면 설치하지 않고 이유를 표시합니다. 내려받아 둔 사본이 손상되어 실행되지 않으면 다음 session에서 최신 release를 다시 내려받습니다. 사본을 관리하는 코드는 `scripts/lib/update.mjs`에 있습니다.

설치하거나 업데이트한 session에는 설치한 버전이 한 줄로 표시됩니다. Skill, hook, 규칙은 그 session부터 적용되고 output style, `korean-writer` agent, 답변 확인 mod는 다음 session부터 적용됩니다. 자동 설치와 업데이트는 Git이 추적하는 파일을 변경하지 않으므로 `git status`에 변경이 나타나지 않습니다. 이 도구가 설치하는 파일을 이미 Git이 추적하고 있으면 설치하지 않고 이유를 표시합니다.

`commit-msg` hook은 이 도구를 처음 설치할 때 Git의 기본 위치에 만듭니다. `core.hooksPath`로 위치를 변경한 repository에는 자동으로 만들지 않으며, 사용자가 삭제한 hook도 업데이트할 때 다시 만들지 않습니다.

이 도구의 사본이 없는 컴퓨터에서 GitHub에 접속하지 못하거나 Node.js 20 이상이 없으면 이 도구를 설치하지 못합니다. 이때는 검사가 동작하지 않으며 Claude가 설치 명령을 실행하라고 안내합니다. 인터넷에 연결되지 않아 바로 실패했으면 다음 session에서 다시 시도합니다. 방화벽 등으로 GitHub의 응답이 느리면 session 시작이 최대 30초 늦어집니다. 다만, 그 뒤 약 한 시간 동안은 내려받기를 다시 시도하지 않으므로 그동안 시작하는 session은 늦어지지 않습니다.

프로젝트 설정(`.claude/settings.json`이나 `settings.local.json`)에 이 hook이 있는 프로젝트에만 설치합니다. Hook을 사용자 설정에 등록해도 다른 프로젝트에는 설치하지 않습니다. `--no-auto-update`를 붙여 설치하면 이 hook을 등록하지 않고 이미 등록한 hook은 삭제합니다. 자세한 사용법은 [설치와 사용](usage.md#자동-업데이트)에, 제약은 [제약](limits.md#설치와-업데이트)에 있습니다.

## Skill과 작성 agent 호출 확인

Claude는 session에서 처음 한국어를 쓰기 전에 작성 규칙이 든 `korean-rewrite` skill을 호출하고, 한글이 많은 글은 `korean-writer` agent(작성 agent)에게 맡겨야 합니다. `userprompt.mjs`가 prompt마다 Claude에게 이 절차를 안내합니다.

| 기준 | `korean-rewrite` skill | `korean-writer` agent |
| --- | --- | --- |
| 요구하는 글 | 파일, commit 메시지, PR과 issue 글, 질문, 계획, 파일 설명, 답변 | 파일, commit 메시지, PR과 issue 글 |
| 한글 글자 수 | 20자 이상(`writing-skill-min-hangul`) | 200자 이상(`writer-agent-min-hangul`) |
| 필요한 호출 횟수 | Session마다 한 번 | 요청마다 한 번 |
| 호출 요구를 해제하는 설정 | `writing-skill`의 값을 비웁니다. | `writer-agent`의 값을 비웁니다. |

요청 하나는 사용자가 prompt를 보낸 뒤 Claude가 답변을 마칠 때까지를 말합니다. 대화를 압축한 뒤 skill 본문이 context에 남아 있지 않으면 같은 session에서도 skill을 다시 호출해야 합니다.

이 절차를 거치지 않으면 `pretooluse.mjs`가 도구 실행을 차단하고, 답변은 `stop.mjs`가 한 번 다시 쓰게 합니다. 답변도 작성 agent에게 맡기게 하려면 `writer-agent-answer-min-hangul`을 0보다 큰 값으로 설정합니다.

작성 agent에게 글을 맡긴 요청에서는 skill을 따로 요구하지 않습니다. Subagent가 쓰는 글에는 작성 agent를 요구하지 않고, subagent에게 넘기는 prompt에는 skill도 요구하지 않습니다. 같은 요청에서 같은 이유로 두 번 차단했거나 skill이나 agent가 설치되어 있지 않으면 사용할 수 없는 환경으로 보고 더 요구하지 않습니다.

작성 agent는 작업하던 대화를 보지 않고 Claude가 넘긴 메모와 skill만으로 글을 씁니다. Skill은 미리 불러오고 CLAUDE.md는 불러오지 않도록 설정했지만, 이 설정이 실제로 적용되는지는 실행 기록으로 확인하지 못했습니다.

## 도구 실행 전 검사

`pretooluse.mjs`는 Claude가 다음 도구를 실행하기 직전에 글을 검사합니다.

| 도구 | 검사하는 글 |
| --- | --- |
| `Write`, `Edit`, `MultiEdit`, `NotebookEdit` | Markdown 문서의 본문과 소스 파일의 주석 |
| `Bash` | `git commit`의 메시지, `gh pr`과 `gh issue`로 올리는 제목과 본문 |
| `AskUserQuestion`, `ExitPlanMode`, `SendUserFile` | 사용자에게 보이는 질문, 계획, 파일 설명 |
| `Task`, `Agent` | Subagent에게 넘기는 prompt와 설명 |

`gh pr merge`에 적은 제목과 본문은 merge할 때 만드는 commit의 메시지가 되므로 commit 메시지로 검사합니다.

오류가 있으면 실행을 차단하고 위반 목록을 돌려줍니다. Claude는 이 목록을 보고 글을 수정해 다시 실행합니다. 오류가 없어도 hook이 실행을 승인하지는 않으므로 사용자 승인 절차는 그대로 진행됩니다.

**기존 파일을 수정할 때는 이번 편집으로 새로 발생한 오류만 차단합니다.** 따라서 예전 표기가 남은 파일도 수정할 수 있습니다. 다만, 수정한 줄에 원래 있던 오류와 같은 표현을 한 번 더 쓰면 차단하지 못할 수 있습니다. 새 파일, notebook 셀, commit 메시지, PR과 issue 글은 글 전체를 검사합니다.

파일을 쓸 때 오류가 없으면 이번에 변경한 문단에서 새로 발생한 경고를 최대 5건 Claude에게 알립니다. 알릴 규칙은 `review-rules`로 정합니다. 문장 길이나 목록처럼 글 전체를 보는 규칙은 문서 파일 전체를 검사합니다. 연결 어미 뒤에 찍은 쉼표의 빈도도 문서 파일 전체로 계산합니다. 편집하기 전의 파일에도 같은 규칙의 경고가 있었으면 알리지 않습니다. Claude는 어색한 표현만 수정하고 문맥에 맞는 표현은 수정하지 않습니다.

검사하는 파일에 `>`, `>>`, `tee`, `sed -i`, `perl -i`로 쓰는 shell 명령은 내용과 관계없이 차단합니다. 이런 명령이 무엇을 쓸지 hook이 미리 알 수 없기 때문입니다. Claude에게는 Write나 Edit 도구로 다시 쓰라고 안내합니다.

## 답변 확인

답변은 표시하기 전에 mod가 문단마다 확인하고, 답변을 마치면 `stop.mjs`가 한 번 더 검사합니다. Mod의 코드는 `plugin/korean-answer/`와 `scripts/answer.mjs`에 있습니다.

### 표시 전 확인

1. 빈 줄로 문단이 끝날 때마다 mod가 그 문단을 `answer.mjs`에 넘깁니다.
2. `answer.mjs`가 정해진 낱말을 변경하고 문단을 검사합니다. 오류와 `answer-rewrite-rules`에 적은 규칙의 경고를 문제로 봅니다.
3. 문제가 없으면 바로 표시합니다. 문단 하나를 확인하는 데 약 0.2초가 걸립니다.
4. 문제가 있으면 같은 대화를 이어받은 Claude에게 문제가 있는 문장만 수정하게 합니다. 그동안 화면에 `답변의 표현을 수정하는 중`이 표시됩니다.
5. 45초 내에 수정하지 못했거나 초안에 없던 수치가 추가됐으면 초안을 그대로 표시합니다. 코드, 실패한 결과, 확인할 일이 누락됐을 때도 마찬가지입니다.

Claude를 한 번 더 호출하는 시간과 비용은 수정할 문단이 있을 때만 추가됩니다. 도구를 호출하기 전에 쓰는 진행 보고의 마지막 문단과 한글이 1,500자(`answer-rewrite-max-hangul`)를 넘는 문단에서는 낱말만 변경합니다. Subagent의 답변은 확인하지 않습니다.

일반 독자가 읽을 글을 부탁한 요청의 답변에는 IT 용어 표, `business-term`, `colon` 규칙을 적용하지 않습니다. 사용자가 다른 말투를 정했으면 답변의 말투를 검사하지 않습니다. 말투를 정했는지는 최근 요청 5개까지 확인합니다. 예를 들어 해요체로 써 달라고 요청했으면 그다음 요청의 답변에서도 해요체를 오류로 보지 않습니다.

확인 방식은 `answer-gate`로 정합니다. `replace`로 설정하면 낱말만 변경하고, `off`로 설정하면 확인하지 않습니다.

### 답변을 마친 뒤의 검사

`stop.mjs`는 skill을 호출하지 않았거나 최종 답변에 오류가 있으면 답변을 한 번 다시 쓰게 합니다. 다시 쓴 답변은 검사하지 않습니다.

Mod가 동작하지 않으면 답변이 표시된 뒤에 이 검사만 실행됩니다. 따라서 다시 쓴 답변이 원래 답변 아래에 표시됩니다. Mod는 다음 경우에 동작하지 않습니다.

- Claude Code 버전이 2.1.287보다 낮거나 Desktop 앱 버전이 2.1.286보다 낮은 경우
- `--plugin-dir .claude/skills/korean-answer`를 지정하지 않고 `claude -p`를 실행한 경우
- 조직 설정이 사용자가 설치한 mod를 차단한 경우

프로젝트 folder를 신뢰하지 않았거나, `disableAllHooks`를 켰거나, 조직 설정이 사용자의 hook까지 차단했으면 `stop.mjs`도 실행되지 않으므로 답변을 확인하지 못합니다.

### 문제가 있는 문단만 수정하는 이유

Claude에게 답변을 모두 다시 다듬게 했더니 글은 더 나아지지 않았고 필요한 내용이 누락됐습니다. 그래서 문제가 있는 문단만 수정하게 합니다.

측정은 2026년 12월 23일에 Claude Code 2.1.354와 Opus 5.6으로 했습니다. 한글 150자 이상인 최종 답변을 모두 다듬게 했습니다. 평가할 때 보내는 요청 20가지로 초안과 다듬은 글 44쌍을 얻어, 답변을 평가하는 판정 model(Sonnet)에게 읽게 했습니다.

- 받는 사람의 입장에서 더 나은 글을 선택하게 했을 때 초안을 선택한 경우와 다듬은 글을 선택한 경우가 각각 14쌍이었습니다. 나머지는 비슷하다고 답했습니다.
- 글만 읽고 질문 88개에 답하게 했습니다. 초안에서는 87개, 다듬은 글에서는 84개를 맞혔습니다.

GPT-4에게 정답 여부를 알려 주지 않고 자기 답을 다시 수정하게 하면 수학 문제의 정답률이 낮아지고, 정답과 비교해 틀린 답만 수정하게 하면 높아진다는 [연구](https://arxiv.org/abs/2310.01798)도 있습니다.

## 낱말 자동 치환

대신 쓸 말이 하나로 정해진 낱말은 Claude에게 다시 쓰게 하지 않고 코드가 바로 변경합니다. Hook이 변경한 낱말은 Claude에게 알립니다.

| 키 | 변경하는 표현 | 적용하는 글 |
| --- | --- | --- |
| `auto-replace-rules` | 외래어 표기, 프로젝트 표기, 오타 | 파일, 답변, commit 메시지, PR과 issue 글, 질문, 파일 설명 |
| `message-replace-rules` | IT 용어의 한글 음차, `고치다`와 `지우다`처럼 실무 표현으로 변경할 낱말, 줄 끝의 콜론, 합니다체 문장의 과거형 `했`과 `됐`, 할 일을 알리는 문장의 `향후`와 `앞으로` | 답변, commit 메시지, PR과 issue 글, 질문, 파일 설명 |
| `commit-ending` | 합니다체와 해요체로 끝난 문장의 끝 | Commit 메시지 |

기본 규칙에서는 commit 메시지의 과거형을 변경하지 않습니다. `commit-ending`의 값을 비우면 commit 메시지의 과거형도 변경합니다.

조사도 받침에 맞춰 변경하므로 `콘셉트를`은 `컨셉을`이 됩니다. 동사는 활용형까지 찾고 함께 쓴 말도 확인합니다. 예를 들어 `재발을 막습니다`는 `재발을 방지합니다`로, `접속을 막습니다`는 `접속을 차단합니다`로 변경합니다. 글을 다듬어 달라는 요청이나 일반 독자가 읽을 글을 써 달라는 요청에 답할 때는 실무 표현을 Claude의 작업 보고에서만 변경하고, 과거형은 작업 보고 가운데 인용한 표현이 앞에 있는 문장에서만 변경합니다. 작업 보고를 찾는 기준은 [검사 규칙](rules.md#낱말-자동-치환)에 있습니다. 이때 음차, 콜론, `향후`와 `앞으로`는 변경하지 않습니다. 외래어 표기, 프로젝트 표기, 오타는 변경합니다.

코드, 따옴표 안의 글, 인용 구간, 주소, 이번에 편집하지 않은 줄은 변경하지 않습니다. 다만, 언어 이름이 없거나 `text`, `markdown`으로 표시한 코드 블록에 담은 한국어 글은 사용자가 복사해 쓸 글로 보고 변경합니다. 계획과 subagent에게 넘기는 prompt도 변경하지 않으며, auto mode에서는 질문과 파일 설명도 변경하지 않습니다.

## 검토 model

검사기는 규칙 문서에 정한 표현과 글의 구성만 찾으므로 낱말은 모두 맞는데 문장이 어색한 글은 찾지 못합니다. 그래서 `review.mjs`가 검토 model을 따로 호출해 글을 다시 읽게 합니다. 기본 model은 Sonnet이며 `reviewer-model`로 변경합니다.

이 hook은 Claude가 요청을 마칠 때와 subagent가 끝날 때 background에서 실행되므로 답변이 늦어지지 않습니다. 검토 model은 작업 맥락 없이 다음 글만 읽습니다.

- 파일에 새로 쓴 줄 가운데 한글이 든 줄(소스 파일에서는 주석과 문자열)
- Commit 메시지, PR과 issue 글
- 답변과 진행 보고(subagent의 답변은 제외)

코드 블록, 사용자가 요청에 쓴 문장, `skip-globs`에 든 파일, 이미 검토한 글은 보내지 않습니다.

찾은 표현은 글의 종류에 따라 다음과 같이 전달합니다.

| 글 | 전달 시점 | Claude가 하는 일 |
| --- | --- | --- |
| 파일 | 검토 직후 | 지적이 맞고 뜻이 달라지지 않으면 수정합니다. |
| Commit 메시지 | 검토 직후 | Push하기 전에만 수정합니다. |
| PR과 issue 글 | 검토 직후 | 수정하지 않고 사용자에게 알립니다. |
| 답변 | 다음 요청 | 이후 답변에 반영합니다. |

지적을 받아 수정한 글은 다시 검토하지 않습니다.

검토 model을 호출할 때마다 Claude Code 계정의 사용량이 증가합니다. 측정한 비용과 정확도는 [검사 규칙](rules.md)에 있습니다. 검토하지 않으려면 `reviewer-model:`의 값을 비웁니다. 이 줄을 삭제하면 기본값인 Sonnet으로 검토합니다. 답변만 제외하려면 `reviewer-answer-min-hangul`을 `0`으로 설정합니다.

검토 model에게 주는 지시는 `scripts/lib/review.mjs`의 `REVIEWER_PROMPT`에 있습니다.

## Commit 메시지 검사

`commit-msg.mjs`는 Git의 `commit-msg` hook이므로 사람이 직접 하거나 다른 프로그램으로 하는 commit도 검사합니다. 정해진 낱말과 문장 끝을 변경한 뒤 변경한 내용을 terminal에 출력하고, 오류가 있으면 commit을 중단합니다. `설정을 수정하였습니다`는 `설정을 수정함`으로 변경합니다. 변경하지 않는 문장은 [검사 규칙](rules.md#commit-메시지의-종결-표현)에 있습니다. 문장 끝을 변경하는 코드는 `scripts/lib/commit.mjs`에 있습니다.

이 hook은 commit하는 worktree에 설치된 검사기와 규칙을 사용합니다. 검사기가 설치되지 않은 worktree에서는 검사하지 않습니다. PATH에서 Node.js를 찾지 못하는 환경에서도 검사하지 않고 commit을 진행합니다. Shell 설정을 읽지 않는 GUI 프로그램에서 commit하면 이런 상황이 발생할 수 있습니다. 이미 다른 `commit-msg` hook이 있으면 설치 script가 덮어쓰지 않으므로, 그 hook이 검사기를 실행하도록 직접 수정해야 합니다.

## 규칙 문서를 찾는 순서

검사기는 다음 순서로 찾아 처음 찾은 문서 하나만 읽습니다.

1. `KOREAN_STYLE_RULES` 환경 변수에 적은 문서
2. 프로젝트의 `.korean-style/rules.md`
3. 프로젝트에 설치된 기본 규칙(`.korean-style/docs/defaults.md`)
4. 실행 중인 script와 함께 설치된 `rules.md`와 `docs/defaults.md`
5. 프로젝트의 `docs/rules.md`(이 도구의 repository에서 사용)

여기에서 프로젝트는 Claude Code session을 연 프로젝트이며, 아래에서는 session 프로젝트라고 부릅니다. 환경 변수에 적은 상대 경로도 session 프로젝트의 root directory를 기준으로 합니다.

기본 규칙을 그대로 쓰는 프로젝트에는 `rules.md`가 없으므로 `defaults.md`를 읽습니다. 이 파일은 업데이트할 때 함께 교체되어 새 기본 규칙이 바로 적용됩니다. 프로젝트에 `rules.md`를 만들면 기본 규칙 대신 `rules.md`만 읽습니다. 따라서 새 release에서 추가된 규칙은 `rules.md`에 직접 추가해야 적용됩니다. 다만, `writing-skill`, `reviewer-model`, `answer-gate`처럼 코드에 기본값이 있는 키는 `rules.md`에 없어도 기본값으로 동작합니다.

검사기는 문서에서 `korean-style-rules` 코드 블록만 읽습니다. Hook은 실행될 때마다 문서를 새로 읽으므로 수정한 규칙은 다음 검사부터 적용됩니다. 문서를 읽지 못하면 CLI 검사 명령은 종료 코드 1로 끝나고, hook은 금지 문자와 생성 표시 같은 일부 규칙만 적용하고 작업을 중단하지 않습니다.

### 하위 프로젝트

Session 프로젝트 안의 directory에 `.korean-style/rules.md`나 `.korean-style/docs/defaults.md`가 따로 있으면 그 directory를 하위 프로젝트로 봅니다. Session 프로젝트 안에 만든 Git worktree나 monorepo의 package가 여기에 해당합니다. 규칙 문서가 없어도 `.claude/settings.json`에 이 도구의 hook이 등록된 directory는 하위 프로젝트로 보고 기본 규칙으로 검사합니다. 기본 규칙을 사용하는 프로젝트를 새로 clone하면 그 프로젝트에서 session을 시작하기 전까지는 규칙 문서가 없습니다. 그래서 규칙 문서만 확인하면 이런 프로젝트를 하위 프로젝트로 인식하지 못합니다.

파일은 그 파일에서 가장 가까운 상위 directory의 규칙 문서로 검사합니다. `skip-globs` 같은 경로 pattern도 하위 프로젝트의 root directory를 기준으로 확인합니다. CLI의 `--file`과 `--all`도 같은 방식으로 파일마다 규칙 문서를 찾고, `--text`와 `--stdin`은 명령을 실행한 directory를 기준으로 찾습니다.

Claude Code hook은 답변, commit 메시지, PR과 issue 글, 질문이 어느 하위 프로젝트의 글인지 알 수 없으므로 session 프로젝트의 규칙으로 검사합니다. Skill, 작성 agent, 검토 model의 설정과 검사기 버전도 session 프로젝트를 따릅니다. `KOREAN_STYLE_RULES`를 설정하면 하위 프로젝트를 찾지 않고 그 문서만 사용합니다.

## 설치할 때 추가하는 설정

설치 script는 hook 이외에 다음 설정을 `.claude/settings.json`에 추가합니다. 프로젝트가 이미 정한 값은 변경하지 않습니다. 다만, `--activate`를 붙이면 다른 output style을 선택한 프로젝트에서도 `outputStyle`을 `korean-style`로 변경합니다.

| 설정 | 하는 일 |
| --- | --- |
| `outputStyle` | Session을 시작할 때 말투와 기본 원칙을 system prompt에 넣습니다. |
| `attribution` | Commit 메시지와 PR 설명에 Claude의 생성 표시가 붙지 않게 합니다. |
| `env`의 `CLAUDE_CODE_THINKING_DISPLAY_UPDATES` | Server가 요약한 진행 보고를 화면에 표시하지 않게 합니다. |

마지막 설정이 없으면 server는 Claude가 도구를 호출하는 사이에 쓴 진행 보고의 일부를 요약한 문장으로 대체해 보냅니다. 이 문장은 Claude가 쓴 글이 아니므로 skill과 검사기를 거치지 않습니다. 이 동작은 Claude Code 2.1.310에서 확인했습니다.

설치 script는 skill과 output style의 `register:begin` 주석과 `register:end` 주석 사이를 선택한 말투의 문구로 채웁니다. 말투별 문구는 `skill/korean-style/register/`에 있습니다.

## 검사기의 처리 순서

모든 검사는 `scripts/lib/check.mjs`의 `checkText`를 거칩니다. Hook과 CLI는 글의 종류를 정해 이 함수에 넘깁니다.

| 종류 | 검사하는 글 |
| --- | --- |
| `chat` | 답변, 질문, 계획, 파일 설명 |
| `doc` | Markdown 문서, subagent에게 넘기는 prompt |
| `comment` | 소스 파일의 주석 |
| `commit` | Commit 메시지 |
| `post` | PR과 issue 글 |

파일의 종류는 경로로 정합니다. `skip-globs`와 일치하는 파일은 검사하지 않고, `doc-globs`와 `source-globs`를 확장자보다 먼저 확인합니다. 그다음 Markdown 확장자는 `doc`으로, 지원하는 소스 확장자는 `comment`로 정합니다. 나머지 파일은 검사하지 않습니다.

`checkText`는 다음 순서로 글을 처리합니다.

1. 분리된 한글 자모를 완성형 음절로 합칩니다(NFC). `doc`에서는 `quote-marker`로 표시한 인용 구간을 제외합니다.
2. 일반 독자가 읽는 글인지 확인합니다. 경로가 `general-reader-globs`와 일치하거나 문서에 `<!-- korean-style: general-reader -->` 줄이 있으면 IT 용어 표, `business-term`, `colon` 규칙을 적용하지 않습니다.
3. `comment`에서는 주석만 남기고 `doc`과 같은 규칙으로 검사합니다.
4. 코드 블록과 인라인 코드를 같은 길이의 공백으로 변경합니다. 그래서 보고하는 줄 번호가 원문과 같습니다.
5. 규칙 module을 차례로 실행합니다. 말투, 오타, IT 용어를 비롯한 여러 규칙은 따옴표 안의 글을 검사하지 않습니다. 소스 주석은 파일 여러 곳에 나눠 쓴 글이므로 글 전체를 보는 규칙을 적용하지 않습니다.
6. 코드 블록 안쪽은 emoji를 제외한 금지 문자, 말투, 외래어 표기, 오타, 생성 표시 같은 일부 규칙으로만 검사합니다. 명령을 실행한 결과가 든 코드 블록에서는 금지 문자와 생성 표시만 찾습니다.
7. `advisory-rules`에 든 규칙의 위반은 경고로, 나머지는 오류로 보고합니다. 답변과 도구에 넘기는 글에서는 `chat-advisory-rules`에 든 규칙의 위반도 경고로 보고합니다.

## 규칙 module

`scripts/lib/rules/`의 module을 아래 순서로 실행합니다. 등급은 기본 규칙을 기준으로 적었습니다.

| Module | 찾는 표현 | 등급 |
| --- | --- | --- |
| `chars.mjs` | 가운뎃점, 줄표, emoji, 한자 같은 금지 문자와 깨진 글자 | 오류 |
| `register.mjs` | 정한 말투와 다른 어미, `chat`에 쓴 명령과 금지 호칭, 칭찬, 사용자의 감정에 동조하는 표현, 영어로만 쓴 글 | 오류(영어로만 쓴 글은 경고) |
| `habits.mjs` | 답변의 인사와 머리말, 묻지 않은 제안 | 오류 |
| `punctuation.mjs` | 쉼표의 수와 위치 | 경고 |
| `structure.mjs` | 이중피동, 긴 문장, 복수 접미사, 명사형 종결과 지시 표현의 빈도, `~적`과 `~의`의 빈도 | 이중피동은 오류, 나머지는 경고 |
| `translationese.mjs` | 번역투 구절, 직역한 동사와 표현, 영어를 그대로 옮긴 제목, 허가나 승인 여부만 묻는 요청 | 경고 |
| `vocabulary.mjs` | 외래어 표기, 오타, IT 용어, 한자어, 구어, 문서에 더 알맞은 말이 있는 낱말, 보고서에 맞지 않는 일상어, 비유 표현, 상투적인 표현 | 표기와 오타는 오류, 음차는 오류(답변과 도구에 넘기는 글에서는 경고), 나머지는 대부분 경고 |
| `native.mjs` | `나다`, `생기다`, `견주다`, `나쁘다`, `손보다`, `들여다보다`, `고르다`처럼 더 분명한 말로 수정할 동사와 형용사 | 경고 |
| `connectives.mjs` | 이유를 밝힌 문장 바로 뒤의 `그래서` | 경고 |
| `density.mjs` | 굵은 글씨와 대조 구문의 빈도, 괄호로 영어를 덧붙인 용어, 한 문단이나 글 전체에서 반복한 표현 | 경고 |
| `attribution.mjs` | Commit 메시지와 PR 설명에 붙는 생성 표시 | 오류 |
| `notation.mjs` | 첫머리의 영어 소문자, 달러 금액, 제목 형식 | 오류(답변과 도구에 넘기는 글에서는 경고) |
| `readability.mjs` | 문장 속 계산식, 많은 수치, 긴 괄호, 이름표로 시작하는 문단 | 경고 |
| `composition.mjs` | 길이가 비슷한 문장과 문단, 문단 없이 이어진 목록, 같은 말로 끝난 문장, 섞어 쓴 말투, 조사 없이 이어 쓴 명사처럼 글의 구성에 관한 표현 | 경고 |
| `colon.mjs` | 이름표나 문장 뒤의 콜론 | 오류 |
| `selfReference.mjs` | Bot이 자신을 부르는 1인칭 표현 | 오류(`--bot`을 붙였을 때만 실행) |

같은 directory의 `terms.mjs`는 규칙이 아니라 낱말 표에서 표현을 찾는 공용 함수를 모은 파일입니다. `closing.mjs`에는 할 일을 알리는 문장과 글 뒷부분의 전망에서 `향후`와 `앞으로`를 찾는 함수가 있습니다. 할 일을 알리는 문장에서 이런 부사를 찾는 함수는 낱말을 치환하는 코드도 사용합니다. Commit 메시지의 문장 끝을 확인하는 `commit-ending` 규칙은 `scripts/lib/commit.mjs`에 있습니다.

새 규칙은 `checkText`의 실행 목록에 추가하고, 이름은 [검사 규칙](rules.md#보고에-나오는-규칙-이름)의 표에 적어야 합니다. 코드를 수정한 뒤에는 `npm run gate`로 자체 검사, 전체 파일 검사, test를 실행합니다.
