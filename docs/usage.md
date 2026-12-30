# 설치와 사용

설치 명령은 프로젝트마다 한 번만 실행하면 됩니다. 변경된 설정 파일을 commit하면 팀원의 컴퓨터나 다른 컴퓨터에서는 Claude Code를 열 때 자동으로 설치되고, 새 버전도 자동으로 적용됩니다.

## 설치 방법

Node.js 20 이상, npm, Git, Claude Code가 필요하며 macOS, Linux, WSL에서 사용할 수 있습니다. Commit 메시지 검사와 다른 컴퓨터의 자동 설치는 Git repository에서만 동작합니다. Git repository가 아닌 프로젝트에서 두 기능을 사용하려면 `git init`을 먼저 실행합니다.

1. 프로젝트 root directory에서 설치 명령을 실행하고 `doctor`로 설치 상태를 확인합니다. 실패한 항목이 있으면 [문제 해결](#문제-해결)을 확인합니다.

   ```sh
   npx -y github:nerdkim/korean-rewrite --target . --activate
   node .korean-style/scripts/doctor.mjs
   ```

2. Claude Code를 재시작합니다.
3. 변경된 설정 파일을 commit합니다. 말투를 `해요체`나 `혼용`으로 정했으면 `.korean-style/rules.md`와 `.korean-style/defaults.sha256`도 함께 commit합니다.

   ```sh
   git add .claude/settings.json .gitignore .worktreeinclude
   git commit -m 'chore: korean-rewrite 설치'
   ```

npx를 사용할 수 없으면 repository를 내려받아 설치 script를 실행합니다.

```sh
git clone --depth 1 https://github.com/nerdkim/korean-rewrite.git /tmp/korean-rewrite
node /tmp/korean-rewrite/scripts/install.mjs --target . --activate
```

### 설치 option

| Option | 설명 |
| --- | --- |
| `--target <경로>` | 설치할 프로젝트의 root directory입니다. 반드시 지정해야 합니다. |
| `--activate` | Output style을 `korean-style`로 변경합니다. 이 option이 없으면 이미 선택한 output style이 유지됩니다. |
| `--register <말투>` | Claude가 사용할 말투를 `합니다체`(기본값), `해요체`, `혼용` 가운데 하나로 정합니다. `혼용`은 두 말투를 모두 허용합니다. |
| `--no-auto-update` | 자동 설치와 업데이트를 사용하지 않습니다. 설치 명령을 실행할 때마다 붙여야 합니다. |
| `--force` | 직접 수정한 규칙 문서를 backup하고 새 기본 규칙으로 교체합니다. |
| `--dry-run` | 파일을 변경하지 않고 적용될 말투와 규칙을 미리 보여 줍니다. |

재설치할 때 `--register`를 생략하면 현재 말투가 유지됩니다.

### 설치되는 파일

| 경로 | 내용 | Git |
| --- | --- | --- |
| `.claude/settings.json` | Claude Code hook 여섯 개와 프로젝트 설정 | Commit |
| `.gitignore` | Git에서 제외할 설치 파일의 경로 | Commit |
| `.worktreeinclude` | `claude --worktree`로 만든 worktree에 복사할 설치 파일의 경로 | Commit |
| `.korean-style/scripts/` | 검사기와 hook script | 제외 |
| `.korean-style/docs/` | 기본 규칙과 제약 문서 | 제외 |
| `.korean-style/version`, `.korean-style/LICENSE` | 설치된 버전과 라이선스 | 제외 |
| `.claude/skills/korean-rewrite/` | 한국어 작성 skill | 제외 |
| `.claude/skills/korean-style/` | 검사 규칙을 확인하는 skill | 제외 |
| `.claude/skills/korean-answer/` | 답변을 표시하기 전에 확인하는 plugin(mod) | 제외 |
| `.claude/output-styles/korean-style.md` | 말투와 기본 원칙을 적은 output style | 제외 |
| `.claude/agents/korean-writer.md` | 한글 분량이 많은 글을 작성하는 agent | 제외 |
| `.git/hooks/commit-msg` | Commit 메시지를 검사하는 Git hook | 해당 없음 |

제외로 표시한 파일은 설치하거나 업데이트할 때마다 새로 만들어지므로 직접 수정하지 않습니다. 말투를 `해요체`나 `혼용`으로 정했거나 규칙을 직접 수정한 프로젝트에서는 `.korean-style/rules.md`도 commit합니다. 이 문서의 수정 여부를 확인하는 `.korean-style/defaults.sha256`이 있으면 함께 commit합니다.

`.claude/settings.json`에는 hook과 `outputStyle` 외에 다음 두 값이 추가됩니다. 이미 정한 값이 있으면 변경하지 않습니다.

- `attribution`은 비워 두어 commit 메시지와 PR 설명에 생성 표시가 붙지 않게 합니다.
- `env`의 `CLAUDE_CODE_THINKING_DISPLAY_UPDATES`는 `0`으로 정합니다. Claude가 작업 중에 쓴 진행 보고의 일부는 API server가 요약한 문장으로 대체됩니다. 이 문장은 skill과 검사기를 거치지 않으므로 화면에 표시하지 않게 합니다.

`CLAUDE.md`, 다른 hook, 권한, MCP 설정, 사용자 전역 설정, `.claude/settings.local.json`은 변경하지 않습니다.

## 자동 업데이트

팀원은 설치 명령을 실행할 필요가 없습니다. Repository를 clone하거나 pull한 뒤 Claude Code를 열면 commit한 `.claude/settings.json`의 `SessionStart` hook이 이 도구를 설치하고 업데이트합니다. 새로 만든 Git worktree에서도 같습니다. 컴퓨터에서 처음 설치할 때는 내려받는 데 몇 초가 걸리지만, 이미 설치된 프로젝트에서는 session 시작이 거의 늦어지지 않습니다.

새 release가 있는지는 session을 시작할 때 background에서 확인합니다. 마지막으로 확인한 지 1시간이 지나지 않았으면 확인하지 않습니다. 내려받은 버전은 그 컴퓨터에서 다음에 시작하는 session부터 적용됩니다. 업데이트해도 Git이 추적하는 파일은 변경되지 않으므로 commit할 파일이 없습니다.

설치하거나 업데이트한 session에는 설치한 버전이 표시됩니다. Skill, hook, 규칙은 그 session부터 적용되고, output style, 작성 agent, mod는 다음 session부터 적용됩니다. 내부 동작은 [동작 원리](how-it-works.md#자동-설치와-업데이트)에, 제약은 [제약](limits.md#설치와-업데이트)에 있습니다.

다음 경우에는 설치 명령을 직접 실행합니다.

- v0.9.0 이하를 설치한 프로젝트에서는 설치 명령을 한 번 실행해야 자동 업데이트가 시작됩니다. 팀원의 컴퓨터에도 적용하려면 변경되거나 삭제된 파일을 commit합니다.
- 새 release에서 달라진 hook 설정과 `.gitignore` 내용은 자동으로 적용되지 않습니다. `doctor`가 빠진 hook을 알려 주면 설치 명령을 실행하고 변경된 파일을 commit합니다.
- `.claude/settings.json`을 Git에서 제외했거나 Git repository가 아닌 프로젝트에서는 컴퓨터마다 설치 명령을 한 번 실행합니다. 그 뒤에는 자동으로 업데이트됩니다.

v0.9.0 이하를 설치하고 CI나 제품 코드에서 검사기를 직접 실행하는 프로젝트에서는 설치 명령을 실행하기 전에 `.korean-style/defaults.sha256`을 삭제합니다. 그러면 기존 `.korean-style/rules.md`가 유지되어 검사기가 전과 같은 규칙으로 검사합니다. `defaults.sha256`을 삭제하지 않으면 수정한 적이 없는 `rules.md`가 설치 중에 삭제되거나 교체되어 새 기본 규칙이 적용됩니다.

### 자동 업데이트 해제

자동 업데이트는 GitHub에서 내려받은 코드를 실행합니다. 검토한 버전만 사용해야 하면 버전을 지정하고 `--no-auto-update`를 붙여 설치합니다.

```sh
npx -y github:nerdkim/korean-rewrite#v0.14.0 --target . --activate --no-auto-update
```

이 option을 붙이면 이 도구가 등록한 `SessionStart` hook도 삭제되므로 다른 컴퓨터에 자동으로 설치되지 않습니다. 따라서 clone한 사람마다 같은 명령을 실행하고, 업데이트할 때는 버전을 변경해 다시 실행해야 합니다.

## 사용 방법

Claude Code를 재시작한 뒤에는 평소처럼 한국어로 요청하면 됩니다. Claude는 한국어를 쓰기 전에 `korean-rewrite` skill을 호출하고, hook과 mod가 글을 검사합니다.

- 답변은 문단 단위로 표시되며, 오류가 있는 문단은 Claude가 수정한 뒤에 표시됩니다.
- 파일, commit 메시지, PR과 issue에 올리는 글에 오류가 있으면 hook이 작업을 차단하고 Claude에게 수정하게 합니다. 기존 파일에서는 이번 편집으로 새로 발생한 오류만 차단합니다. 이런 글에 한글을 한 번에 200자 이상 쓸 때는 작성 agent가 씁니다.
- Claude가 요청 처리를 마치면 검토 model이 background에서 글을 다시 읽고 어색한 표현을 지적합니다. 답변에 대한 지적은 다음 답변부터 반영됩니다.
- 사람이 직접 commit할 때도 Git의 `commit-msg` hook이 메시지를 검사합니다. 정해진 낱말을 변경하고 문장 끝을 `수정함`처럼 `~함`으로 변경합니다. 오류가 있으면 commit을 중단합니다.

작성 agent가 글을 쓸 때, Claude가 답변의 문단을 수정할 때, 검토 model이 글을 다시 읽을 때마다 Claude Code 계정의 사용량이 증가합니다. 세 기능을 끄는 방법은 [규칙 변경](#규칙-변경)에 있습니다.

요청에 `해요체로 써 줘`처럼 말투를 적으면 그 요청과 이어지는 요청 네 개까지는 답변의 말투를 검사하지 않습니다.

글을 다듬거나 번역할 때는 `/korean-rewrite docs/guide.md를 다듬어 주십시오`처럼 skill을 직접 호출할 수도 있습니다.

### 검사기 실행

Claude 없이 글을 검사할 때는 검사기를 직접 실행합니다.

```sh
node .korean-style/scripts/check-korean.mjs --file docs/guide.md
```

| Option | 설명 |
| --- | --- |
| `--file <경로>` | 파일 하나를 검사합니다. |
| `--text <문장>`, `--stdin` | 문장이나 표준 입력을 검사합니다. |
| `--all` | 프로젝트의 문서와 소스 주석을 모두 검사합니다. |
| `--fix` | 규칙 문서에 정한 낱말을 변경합니다. `--target commit`과 함께 쓰면 문장 끝도 변경합니다. `--file`과 함께 쓰면 파일에 저장합니다. |
| `--target <종류>` | 글의 종류를 `chat`, `doc`, `comment`, `commit`, `post` 가운데 하나로 정합니다. `post`는 PR과 issue에 올리는 글입니다. `--text`와 `--stdin`의 기본값은 `chat`입니다. |
| `--strict` | 경고만 있어도 종료 코드 1로 끝납니다. |
| `--explain <규칙>` | 규칙 문서에서 그 규칙의 설명을 찾아 보여 줍니다. |

종료 코드는 오류가 있으면 1, 사용법이 틀리면 2이고 경고만 있으면 0입니다.

`node .korean-style/scripts/gate.mjs`는 검사기 자체 검사, 규칙 문서 검사, 전체 파일 검사를 한 번에 실행합니다.

## 규칙 변경

`.korean-style/rules.md`의 `korean-style-rules` 블록에서 값을 수정하고 commit합니다. 수정한 값은 재시작하지 않아도 다음 요청부터 적용됩니다. 기본 규칙을 사용하는 프로젝트에는 이 파일이 없으므로 먼저 다음 명령으로 만듭니다.

```sh
cp .korean-style/docs/defaults.md .korean-style/rules.md
```

자주 변경하는 키는 다음과 같습니다. 나머지 키와 작성 형식은 [검사 규칙](rules.md#키-설명)에 있습니다.

| 키 | 용도 | 값의 예 |
| --- | --- | --- |
| `required-spelling` | 자동으로 변경할 팀 표기 | `홈페이지=웹사이트` |
| `past-tense-forms` | 답변과 PR, issue 글에서 변경할 과거형 | `했=하였`. `=` 뒤를 비운 말은 변경하지 않습니다. |
| `commit-ending` | Commit 메시지의 문장을 끝낼 말 | `함`. 값을 비우면 문장 끝을 `~함`으로 변경하지 않습니다. |
| `closing-adverbs` | 할 일이나 전망을 알리는 문장에서 시점을 밝히지 않고 쓰면 경고할 부사 | `향후=`. `=` 뒤를 비운 말은 할 일을 알리는 문장에서 자동으로 삭제합니다. 답변, commit 메시지, PR과 issue에 올리는 글에만 적용합니다. |
| `business-terms` | 보고서에 쓰지 않을 일상어 | `배상할 돈=손해배상금` |
| `figurative-words` | 업무 글에 쓰지 않을 비유 표현 | `버팀목이 되다=도움이 되다` |
| `cliches` | 새 정보 없이 습관처럼 쓰는 표현 | `놀랍게도=`. `=` 뒤를 비우면 대신 쓸 말 없이 알립니다. |
| `max-list-run` | 문단 없이 이어 쓸 수 있는 목록의 수 | `2`. `0`이면 검사하지 않습니다. |
| `colon-exempt` | 콜론을 붙여도 되는 항목 이름 | `일시` |
| `advisory-rules` | 차단하지 않고 경고만 할 규칙 | 검사 결과에 나온 규칙 이름 |
| `skip-globs` | 검사하지 않을 파일 | `drafts/**` |
| `general-reader-globs` | 일반 독자가 읽는 파일 | `notices/**` |
| `answer-gate` | 답변을 표시하기 전의 확인 | `off`는 확인하지 않고 `replace`는 낱말만 변경합니다. |
| `reviewer-model` | 검토 model | `opus`, `haiku`. 값을 비우면 검토하지 않습니다. |
| `writer-agent` | 작성 agent | 값을 비우면 사용하지 않습니다. |

IT 용어를 한글로 쓰게 하려면 `banned-transliteration`, `ambiguous-transliteration`, `banned-translation`으로 시작하는 줄을 모두 삭제하고, 프로젝트의 `CLAUDE.md`에도 IT 용어를 한글로 적으라는 지시를 추가합니다. 규칙을 수정해도 skill의 지시는 변경되지 않기 때문입니다. 작성 agent는 `CLAUDE.md`를 읽지 않도록 설정되어 있습니다. 따라서 `CLAUDE.md`에는 이 agent에게 넘기는 메모에도 같은 지시를 적으라는 내용을 함께 추가합니다.

Commit 메시지도 프로젝트의 말투로 쓰게 하려면 `commit-ending`의 값을 비우고 `CLAUDE.md`에도 지시를 추가합니다. 추가할 내용은 [검사 규칙](rules.md#commit-메시지의-종결-표현)에 있습니다.

일반 독자가 읽는 파일에서는 IT 용어 표기, 보고서 용어, 콜론을 검사하지 않습니다. 문서 하나만 지정하려면 그 문서에 `<!-- korean-style: general-reader -->` 줄을 넣습니다. 그대로 인용한 글은 `<!-- korean-style-quote -->` 줄과 `<!-- /korean-style-quote -->` 줄 사이에 넣으면 검사하지 않습니다.

말투는 `register` 값 대신 설치 명령의 `--register`로 변경해야 skill과 output style의 지시도 함께 변경됩니다.

`rules.md`를 만든 프로젝트에는 업데이트로 추가된 규칙이 적용되지 않습니다. 다만, `answer-gate`처럼 코드에 기본값이 있는 키는 `rules.md`에 없어도 기본값으로 동작합니다.

새 기본 규칙으로 교체하려면 `--force`를 붙여 설치 명령을 실행합니다. 원래 규칙은 `.korean-style/rules.backup-*.md`에 backup됩니다. 계속 사용할 값이 있으면 이 파일에서 `rules.md`로 옮겨 적습니다. 말투가 합니다체인 프로젝트에서는 `rules.md`가 삭제되므로 위의 `cp` 명령으로 먼저 다시 만듭니다. `--register`로 만든 뒤 수정하지 않은 `rules.md`는 설치 명령을 다시 실행하면 `--force` 없이도 교체됩니다. 변경된 파일은 commit합니다.

하위 directory에 규칙을 따로 두는 방법과 규칙 문서를 찾는 순서는 [동작 원리](how-it-works.md#규칙-문서를-찾는-순서)에 있습니다.

## 다른 코딩 agent

Codex와 Gemini CLI에서는 commit 메시지만 자동으로 검사하고, 나머지 기능과 자동 설치는 동작하지 않습니다. 따라서 Claude Code를 사용하지 않는 사람은 repository를 clone한 뒤 설치 명령을 직접 실행해야 합니다.

다른 agent도 같은 기준으로 글을 쓰게 하려면 `AGENTS.md`나 `GEMINI.md`에 다음 지시를 추가합니다.

```text
한국어를 쓰기 전에 `.claude/skills/korean-rewrite/SKILL.md`를 읽고 그 순서를 따릅니다.
한국어 파일을 저장한 뒤 `node .korean-style/scripts/check-korean.mjs --file <경로>`로 검사하고 오류를 수정합니다.
```

## 제거

1. `.claude/settings.json`의 `hooks`에서 명령에 `scripts/hooks/sessionstart.mjs`나 `.korean-style/scripts/hooks/`가 든 항목을 삭제합니다. `SessionStart` 항목을 남기면 다음 session에서 다시 설치됩니다. `outputStyle` 값이 `korean-style`이면 삭제하거나 원래 사용하던 값으로 변경합니다. 이 도구가 추가한 `attribution` 값과 `env`의 `CLAUDE_CODE_THINKING_DISPLAY_UPDATES`도 삭제합니다.
2. `.gitignore`와 `.worktreeinclude`에서 `# korean-style`로 시작하는 줄과 그 아래에 있는 이 도구의 경로를 삭제합니다.
3. 설치된 파일을 삭제합니다.

   ```sh
   rm -rf .korean-style .claude/skills/korean-rewrite .claude/skills/korean-style .claude/skills/korean-answer
   rm -f .claude/output-styles/korean-style.md .claude/agents/korean-writer.md
   ```

4. `git rev-parse --git-path hooks/commit-msg`로 찾은 파일에 `korean-style commit hook`이 적혀 있으면 그 파일을 삭제합니다. 기존 hook에 직접 추가한 줄이 있으면 그 줄만 삭제합니다.
5. 다른 프로젝트에서도 이 도구를 사용하지 않으면 `${XDG_CACHE_HOME:-$HOME/.cache}/korean-rewrite`를 삭제합니다.

변경된 파일을 commit한 뒤 다른 컴퓨터에서도 3번부터 5번까지 실행합니다. 설치된 파일은 Git이 추적하지 않기 때문입니다.

## 문제 해결

먼저 `node .korean-style/scripts/doctor.mjs`로 설치 상태를 확인합니다. 파일이나 skill이 없다는 항목은 설치 명령을 다시 실행하면 해결되고, 나머지 항목에는 대부분 해결 방법이 함께 출력됩니다. `--activate` 없이 설치해 다른 output style을 사용하면 `outputStyle` 항목이 실패로 나오지만 skill과 hook은 동작합니다.

### 자동 설치와 업데이트 실패

Claude가 설치 명령을 실행해 달라고 안내하거나 새 버전이 적용되지 않으면 다음을 확인합니다.

- `SessionStart` hook이 든 `.claude/settings.json`이 commit되어 있어야 합니다.
- Claude Code에서 프로젝트 folder를 신뢰한다고 선택해야 hook이 실행됩니다.
- Hook을 실행하는 shell의 PATH에 Git과 Node.js 20 이상이 있어야 합니다.
- 처음 설치하는 컴퓨터에서는 GitHub에 접속할 수 있어야 합니다. 인터넷에 연결되지 않아 실패했으면 연결한 뒤 Claude Code를 다시 엽니다. GitHub의 응답이 느려 실패했으면 한 시간 동안 내려받기를 다시 시도하지 않으므로 설치 명령을 직접 실행합니다.

마지막 업데이트가 실패했으면 `doctor`가 그 이유를 알려 줍니다. 업데이트가 계속 실패하면 `${XDG_CACHE_HOME:-$HOME/.cache}/korean-rewrite`를 삭제하고 Claude Code를 다시 엽니다. 그러면 최신 release를 새로 내려받습니다.

이 도구가 설치하는 파일을 Git이 추적하고 있다는 안내가 표시되면 다음 명령으로 추적을 해제하고 commit합니다. 이 명령을 실행한 컴퓨터의 파일은 삭제되지 않습니다. 다른 컴퓨터에서는 이 commit을 pull할 때 파일이 삭제되며, 다음 session을 시작할 때 자동으로 다시 설치됩니다.

```sh
git rm -r -q --cached --ignore-unmatch .korean-style/scripts .korean-style/docs .korean-style/LICENSE .korean-style/version \
  .claude/skills/korean-rewrite .claude/skills/korean-style .claude/skills/korean-answer \
  .claude/output-styles/korean-style.md .claude/agents/korean-writer.md
```

### Skill과 hook 미적용

Claude Code를 재시작합니다. 그래도 적용되지 않으면 `.claude/settings.local.json`에 `disableAllHooks`나 다른 `outputStyle`이 있는지 확인합니다. Git worktree에서는 main worktree의 `settings.local.json`도 확인합니다.

`doctor`는 조직 정책, session option, 사용자 전역 설정을 확인하지 못합니다. 적용 중인 설정의 출처는 Claude Code의 `/status`로 확인합니다.

### 답변 확인 미적용

답변이 문단 단위로 표시되지 않으면 mod가 동작하지 않는 상태입니다. 다음 조건을 확인합니다.

- Claude Code는 2.1.287 이상, Desktop 앱은 2.1.286 이상이어야 합니다.
- 프로젝트 folder를 신뢰한다고 선택해야 합니다.
- `claude -p`에는 `--plugin-dir .claude/skills/korean-answer`를 붙여야 합니다.

### 기존 `commit-msg` hook 사용

설치 script는 이미 있는 `commit-msg` hook을 변경하지 않습니다. 사람이 직접 하거나 다른 프로그램으로 하는 commit도 검사하려면 기존 hook에 다음 두 줄을 추가합니다. `doctor`는 기존 hook의 내용을 확인하지 못하므로 그 뒤에도 주의 항목을 표시합니다.

```sh
f=.korean-style/scripts/hooks/commit-msg.mjs
[ ! -f "$f" ] || ! command -v node >/dev/null || node "$f" "$1" || exit $?
```

자동으로 설치할 때는 Git의 기본 위치(`.git/hooks`)에만 `commit-msg` hook을 만듭니다. `core.hooksPath`로 위치를 변경한 repository와 이 hook을 삭제한 repository에는 자동으로 만들지 않습니다. 이런 repository에 이 hook을 설치하려면 `node .korean-style/scripts/doctor.mjs --install-commit-hook`을 실행합니다.

### 설치 중단

설정 파일의 JSON 형식이 올바르지 않거나, 설치 경로에 symlink가 있거나, 이 도구가 설치하지 않은 같은 이름의 파일이 있으면 설치 script가 파일을 변경하지 않고 중단합니다. 출력된 경로의 파일을 수정하거나 다른 곳으로 옮긴 뒤 설치 명령을 다시 실행합니다.

### 기존 문서의 검사 오류

`--all`이나 `gate`에서 기존 문서의 오류가 나와도 설치에 실패한 것은 아닙니다. Hook은 새로 발생한 오류만 차단하므로 기존 문서도 편집할 수 있습니다.
