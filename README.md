<h1 align="center">korean-rewrite</h1>

<p align="center">
  <strong>Claude가 한 번에 읽히는 한국어 업무 글을 쓰게 하는 Claude Code용 도구입니다.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img alt="라이선스: MIT" src="https://img.shields.io/badge/license-MIT-2dd4bf"></a>
  <a href="https://github.com/nerdkim/korean-rewrite/actions/workflows/gate.yml"><img alt="gate 검사 결과" src="https://github.com/nerdkim/korean-rewrite/actions/workflows/gate.yml/badge.svg"></a>
  <img alt="Node.js 20 이상" src="https://img.shields.io/badge/node-%3E%3D20-339933">
  <img alt="Claude Code skill과 hook" src="https://img.shields.io/badge/Claude%20Code-skill%20%2B%20hook-d97757">
</p>

이 도구를 설치하면 Claude가 한국어 답변, 문서, commit 메시지에서 상대의 질문에 먼저 답하고, 판단에 필요한 내용만 업무 용어로 씁니다. 검사기는 답변을 표시하거나 파일을 저장하기 전에 글을 확인하고, 규칙에 어긋난 부분을 Claude가 수정하게 합니다.

## 특징

- **결론부터 씁니다.** 상대가 확인하려는 질문을 먼저 파악하고 결론, 사유, 예외, 다음 조치 순서로 씁니다. 작업 경위처럼 판단에 필요 없는 내용은 쓰지 않습니다.
- **글의 종류와 분야에 맞는 용어를 씁니다.** 보고서와 계약 검토 의견에서는 요청에 `배상할 돈`이라고 적혀 있어도 `손해배상금`으로 씁니다.
- **번역투를 쓰지 않습니다.** `설정하는 것이 가능합니다`는 `설정할 수 있습니다`로 쓰고, `요청에 대한 응답`처럼 자연스러운 표현은 그대로 둡니다.
- **개발자가 읽는 글에서는 IT 용어를 영어로 씁니다.** `commit`, `serverless`처럼 쓰는 표기는 이 도구가 정한 기본값이며, 한글로 쓰게 하는 방법은 [규칙 변경](#규칙-변경)에 있습니다.
- **콜론을 붙인 이름표 대신 문장으로 씁니다.** `검증: 통과`는 `검증을 통과했습니다`로 씁니다. `일시: 1월 8일`처럼 값만 적는 이름표에는 콜론을 사용할 수 있습니다.
- **정해진 낱말은 코드가 자동으로 변경합니다.** `스크린숏`은 `스크린샷`으로, 답변과 commit 메시지의 `지웠습니다`는 `삭제했습니다`로 변경합니다. 답변과 commit 메시지에서는 함께 쓴 말도 확인합니다. 그래서 `재발을 막습니다`는 `재발을 방지합니다`로, `접속을 막습니다`는 `접속을 차단합니다`로 변경합니다. 팀에서 쓰는 표기도 규칙 문서(`.korean-style/rules.md`)에 추가할 수 있습니다.
- **답변은 표시하기 전에 문단마다 검사합니다.** 문제가 있는 문단은 Claude가 수정한 뒤에 표시하고, 나머지 문단은 그대로 표시합니다.
- **파일, commit 메시지, PR과 issue 글은 저장하거나 올리기 전에 검사합니다.** 오류가 있으면 저장하거나 올리는 작업을 차단합니다. 요청을 마친 뒤에는 따로 호출한 Claude(검토 model)가 글을 다시 읽고 검사기가 놓친 표현을 지적합니다.

## 설치 방법

Node.js 20 이상, npm, Git, Claude Code가 필요하며 macOS, Linux, WSL에서 사용합니다. 답변을 표시하기 전에 확인하는 기능은 Claude Code 2.1.287 이상에서 동작합니다.

### Claude Code를 이용한 설치

설치할 프로젝트의 root directory에서 Claude Code를 열고 아래 요청을 보내 주십시오.

```text
이 프로젝트에 korean-rewrite(https://github.com/nerdkim/korean-rewrite)를 설치해 주십시오. 프로젝트 root directory에서 `npx -y github:nerdkim/korean-rewrite --target . --activate`를 실행한 뒤 `node .korean-style/scripts/doctor.mjs`로 설치 상태를 확인해 주십시오.
```

Claude가 명령을 실행해도 되는지 물으면 허용하고, 설치가 완료되면 Claude Code를 재시작해 주십시오.

### 직접 설치

프로젝트 root directory에서 아래 명령을 실행한 뒤 Claude Code를 재시작해 주십시오.

```sh
npx -y github:nerdkim/korean-rewrite --target . --activate
node .korean-style/scripts/doctor.mjs
```

- Git repository가 아닌 directory에는 commit 메시지를 검사하는 hook이 설치되지 않습니다. 새 프로젝트이면 `git init`을 먼저 실행해 주십시오.
- `doctor.mjs`는 설치 상태를 확인하고 마지막 줄에 `실패 0개, 주의 0개`와 같은 결과를 출력합니다. 실패한 항목이 있으면 [문제 해결](docs/usage.md#문제-해결)을 확인해 주십시오.
- `--activate`를 붙이면 프로젝트에서 이미 선택한 output style도 `korean-style`로 변경됩니다.
- 해요체를 사용하려면 `--register 해요체`를 추가해 주십시오. 나머지 option과 npx 없이 설치하는 방법은 [설치와 사용](docs/usage.md#설치)에 있습니다.

### 동작 확인

새 session에서 [설치 전후 비교](#설치-전후-비교) 절의 요청을 그대로 보내고, 받은 글을 그 절에 실은 답변과 비교해 주십시오. 같은 요청을 보내도 답변은 매번 다를 수 있습니다.

## 설치 전후 비교

거래처가 회생을 신청한 사실을 재무이사에게 보고하는 글을 써 달라고, 이 도구가 없는 프로젝트와 이 도구를 설치한 프로젝트에 각각 요청했습니다. 이 도구가 없는 프로젝트의 글은 941자이고, 설치한 프로젝트의 글은 579자입니다. 설치한 프로젝트의 글은 재무이사가 결정할 일을 첫 문단에 쓰고, 요청에 적힌 대화체를 회생절차의 용어로 바꿔 썼습니다.

![거래처 회생 신청 보고의 두 답변에서 달라진 점 5가지](docs/images/readme-compare.png)

두 답변은 2026년 12월 23일에 Claude Code 2.1.354에서 Claude Opus 5.6(`claude-opus-5-6`)을 effort medium으로 실행해 받았습니다. 같은 요청을 세 번 보냈고, 첫 번째로 받은 답변을 실었습니다. 비교 항목은 생성형 AI가 `korean-rewrite` skill의 작성 규칙에 따라 정했습니다. 결론의 위치, 용어, 이름표를 붙인 목록, 반복, 글 뒤에 덧붙인 설명을 비교했습니다.

<details>
<summary>요청과 두 답변의 원문</summary>

**요청**

<!-- korean-style-quote -->
> 거래처가 법원에 빚을 줄여달라고 신청했대. 재무이사님께 보고할 글로 써줘.  
> - 12월 15일에 거래처가 법원에 신청함. 회사를 계속하면서 빚을 나눠 갚겠다는 거  
> - 우리가 11월에 보낸 물건값 1,900만원을 아직 못 받음  
> - 법원에 우리가 못 받은 물건값이 있다고 적어 내야 함. 1월 20일까지. 안 내면 한 푼도 못 받을 수 있음  
> - 거래처가 처음에 맡겨둔 보증금이 500만원 있음. 이건 못 받은 물건값이랑 서로 지울 수 있는지 변호사한테 물어보는 중  
> - 1월에 보내기로 한 물건은 일단 멈춰둠. 계속 보낼지 이사님이 정해주셔야 함  
> - 거래처 담당자가 전화로 미안하다고 여러 번 말함  
<!-- /korean-style-quote -->

**이 도구가 없는 프로젝트의 답변**

<!-- korean-style-quote -->
> **제목: [결정 요청] 거래처 회생 신청에 따른 1월 출고 여부**  
>
> 이사님, 거래처 ○○사가 12월 15일 법원에 회생절차를 신청했습니다. 회사를 계속 운영하면서 빚을 나눠 갚겠다는 절차입니다. 저희가 11월에 납품한 물품대금 1,900만 원을 아직 받지 못했습니다.  
>
> **결정해 주실 사항**  
>
> 1월에 보내기로 한 물건을 계속 보낼지 정해 주십시오. 현재는 출고를 멈춰 두었습니다.  
>
> **미수금 현황**  
>
> - **받을 돈:** 1,900만 원입니다.  
> - **보증금:** 거래 초기에 받아 둔 500만 원이 있습니다. 미수금과 상계할 수 있는지 변호사에게 확인하고 있습니다. 상계가 가능하면 남는 미수금은 1,400만 원입니다.  
> - **채권 신고:** 받을 돈이 있다는 사실을 1월 20일까지 법원에 신고해야 합니다. 기한을 넘기면 한 푼도 받지 못할 수 있습니다.  
>
> ---  
>
> 거래처 담당자가 사과했다는 내용은 이사님의 판단에 영향을 주지 않아 뺐습니다. ○○사에는 거래처 이름을 넣어 주세요.  
>
> 보내기 전에 변호사에게 함께 물어보시면 좋은 것이 세 가지 있습니다. 답에 따라 보고 내용이 달라질 수 있습니다.  
>
> 1. **상계 기한:** 상계도 보통 채권 신고 기한 안에 해야 합니다. 1월 20일 전에 상계 통지까지 마쳐야 하는지 확인하세요.  
> 2. **11월 납품일:** 신청 전 20일 이내에 거래처가 받은 물건의 대금은 먼저 변제받을 수 있는 채권(공익채권)으로 인정될 수 있습니다. 대략 11월 25일 이후에 도착한 물건이 있는지 납품일을 확인해 보세요.  
> 3. **1월 출고 조건:** 물건을 보낸다면 선입금을 받는 방법이 가장 안전합니다. 외상으로 보낼 경우 그 대금이 보호되는지도 확인하세요.  
>
> 이사님께 의견까지 함께 올리시려면 "결정해 주실 사항" 끝에 이 문장을 넣으시면 됩니다.  
>
> > 추가 미수를 막기 위해, 선입금을 받는 경우에만 출고하는 방안을 제안드립니다.  
<!-- /korean-style-quote -->

**이 도구를 설치한 프로젝트의 답변**

<!-- korean-style-quote -->
> **거래처 회생절차 개시 신청에 따른 미수금 현황 및 1월 출하 결정 요청**  
>
> 이사님, 거래처가 12월 15일 법원에 회생절차 개시를 신청했습니다. 1월 출하 예정 물품은 우선 출하를 보류했으며, 거래를 계속할지 결정해 주시기 바랍니다.  
>
> 회생절차는 회사가 영업을 계속하면서 채무를 분할 변제하는 절차입니다. 당사는 11월에 납품한 물품대금 1,900만원을 아직 회수하지 못했습니다.  
>
> 이 미수금을 변제받으려면 1월 20일까지 법원에 회생채권으로 신고해야 합니다. 기한 내에 신고하지 않으면 전액을 회수하지 못할 수 있습니다.  
>
> 당사가 보관 중인 거래처의 보증금은 500만원입니다. 이 보증금을 미수금과 상계할 수 있는지 변호사에게 문의했으며 회신을 기다리고 있습니다. 전액 상계가 가능하면 남는 미수금은 1,400만원입니다.  
>
> ---  
>
> 보고 전에 변호사에게 두 가지를 함께 확인해 주십시오. 회생절차에서는 상계도 채권 신고 기한까지 해야 하므로, 답변을 1월 20일 전에 받아야 합니다. 또한 신청 전 20일 이내에 납품한 물품의 대금은 우선 변제받는 공익채권에 해당할 수 있으므로, 11월 말 납품분이 있는지도 확인이 필요합니다.  
<!-- /korean-style-quote -->

</details>

이 요청은 [측정](#측정-결과-상세)에 사용한 요청 10가지 가운데 용어의 차이가 잘 드러나는 사례입니다. 나머지 아홉 가지 요청의 답변은 [설치 전후 예시](docs/examples.md)에 있습니다. 그 가운데에는 이 도구가 없는 프로젝트의 글이 더 나은 요청도 있습니다.

## 사용 방법

Claude Code를 재시작한 뒤에는 따로 할 일 없이 한국어로 요청하면 됩니다. Claude가 한국어를 쓰기 전에 skill을 호출하고, hook이 글을 검사합니다. 답변은 문단 단위로 표시되며, 문단을 수정하는 동안에는 화면 아래에 `답변의 표현을 수정하는 중`이 표시됩니다.

Skill을 직접 호출하려면 메시지 맨 앞에 `/`와 skill 이름을 입력해 주십시오.

| Skill | 사용하는 경우 | 예 |
| --- | --- | --- |
| `korean-rewrite` | 한국어 글 작성과 다듬기, 영어 문서 번역 | `/korean-rewrite docs/guide.md를 자연스러운 한국어로 다듬어 주십시오` |
| `korean-style` | 검사 규칙 확인, 표현이 어색한 이유 찾기 | `/korean-style README.md에서 어색한 표현을 찾아 주십시오` |

### 규칙 변경

`.korean-style/rules.md`의 `korean-style-rules` 블록에서 값을 수정하면 재시작하지 않아도 다음 요청부터 적용됩니다.

| 변경 내용 | 키 | 수정 방법 |
| --- | --- | --- |
| 답변 표시 전 확인 해제 | `answer-gate` | `off`를 적습니다. |
| 팀 표기 자동 변경 | `required-spelling` | `홈페이지=웹사이트`처럼 추가합니다. |
| 보고서에 쓰지 않을 일상어 추가 | `business-terms` | `배상할 돈=손해배상금`처럼 추가합니다. |
| 콜론을 붙여도 되는 이름표 추가 | `colon-exempt` | `일시`처럼 이름표만 적습니다. 콜론 검사를 끄려면 이 키로 시작하는 줄을 삭제합니다. |
| 검토 model 변경 | `reviewer-model` | `opus`나 `haiku`를 적습니다. 값을 비우면 검토하지 않습니다. |
| IT 용어의 영어 표기 검사 해제 | `banned-transliteration`, `ambiguous-transliteration`, `banned-translation` | 세 키로 시작하는 줄을 모두 삭제하고, 키마다 값이 빈 줄을 하나씩 적습니다. |

IT 용어를 한글로 쓰게 하려면 표의 마지막 검사를 해제하고, 프로젝트의 `CLAUDE.md`에 IT 용어를 한글로 적으라고 써야 합니다. 전체 키는 [검사 규칙](docs/rules.md#키-설명)에 있습니다.

### 검사기 실행

Claude 없이도 파일을 검사할 수 있습니다. 오류가 있으면 종료 코드 1로 끝납니다. `--fix`를 추가하면 규칙 문서에 정한 낱말을 변경해 파일에 저장합니다.

```sh
node .korean-style/scripts/check-korean.mjs --file docs/guide.md
node .korean-style/scripts/check-korean.mjs --file docs/guide.md --fix
node .korean-style/scripts/check-korean.mjs --all
```

Codex와 Gemini CLI에서는 commit 메시지만 검사합니다. 두 agent가 같은 규칙으로 한국어를 쓰게 하는 방법은 [다른 코딩 agent](docs/usage.md#다른-코딩-agent)에 있습니다.

## 설치 후 시스템 영향

설치 script는 프로젝트의 `.claude/`와 `.korean-style/`에 파일을 추가하고 프로젝트 설정을 변경합니다. 사용자 전역 설정, `CLAUDE.md`, 다른 hook, 권한, MCP 설정은 변경하지 않습니다.

- `.claude/settings.json`에 Claude Code hook 다섯 개를 등록합니다.
- `.claude/skills/korean-answer/`에 답변을 표시하기 전에 확인하는 mod를 추가합니다. Mod는 Claude Code의 화면과 동작을 변경하는 plugin입니다.
- Output style을 `korean-style`로 설정합니다. `--activate` 없이 설치하면 프로젝트에서 이미 선택한 output style은 그대로 둡니다.
- Commit 메시지와 PR 설명에 `Co-Authored-By: Claude` 같은 생성 표시가 붙지 않도록 `attribution`에 빈 값을 넣습니다. 이미 정한 값이 있으면 그대로 둡니다.
- Server는 Claude가 작업하는 동안 쓴 진행 보고 가운데 일부를 요약한 문장으로 대체해 보냅니다. 이 문장은 skill과 검사기를 거치지 않으므로 화면에 표시되지 않도록 `env`의 `CLAUDE_CODE_THINKING_DISPLAY_UPDATES`에 `0`을 넣습니다. 따라서 요약 대상이 된 진행 보고는 화면에 표시되지 않습니다. 이미 정한 값이 있으면 그대로 둡니다.
- Git repository이면 `commit-msg` hook을 설치하고, `.gitignore`와 `.worktreeinclude`에 설치한 파일의 경로를 추가합니다. `.worktreeinclude`는 `claude --worktree`로 worktree를 만들 때 복사할 파일을 정하는 목록입니다.

Hook이 검토 model을 호출하거나 mod가 Claude에게 문단을 수정하게 할 때마다 Claude Code 계정의 사용량이 증가합니다.

## 재설치

같은 설치 명령을 다시 실행하면 최신 버전으로 변경됩니다. 규칙 문서를 수정하지 않았으면 새 기본 규칙도 적용됩니다.

다만, 직접 수정한 규칙 문서는 그대로 남습니다. 이 문서에는 새로 추가된 키가 없으므로 낱말 자동 변경, 보고서 용어 검사, 콜론 검사 같은 새 기능이 동작하지 않을 수 있습니다. 새 기본 규칙으로 교체하려면 `--force`를 추가해 주십시오. 원래 규칙은 `.korean-style/rules.backup-*.md`에 backup됩니다.

팀에서 함께 사용하는 방법은 [재설치와 팀 공유](docs/usage.md#재설치와-팀-공유)에, 제거 방법은 [제거](docs/usage.md#제거)에 있습니다.

## 측정 결과 상세

업무 글 작성 요청과 개발 질문을 합쳐 10가지를 두 프로젝트에 각각 세 번씩 보냈습니다. 이 도구를 설치한 프로젝트의 답변은 길이의 합계가 절반 수준이었고, 검사기가 찾은 오류도 없었습니다. 답변을 평가하는 Claude Sonnet 5.6(판정 model)이 답변만 읽고 맞힌 질문 수는 비슷했으며, 답을 찾으려면 읽어야 하는 글자 수는 설치한 프로젝트의 답변이 더 적었습니다. 답변을 받는 데 걸린 시간도 비슷했습니다. 다만, 같은 요청을 처음 보냈을 때의 비용은 약 2.2배였습니다.

표의 `평가 입력`은 요청마다 최대 글자 수, 꼭 들어가야 하는 말, 쓰면 안 되는 표현을 정해 둔 파일입니다. `이름표 문단`은 `원인:` 같은 이름표 뒤에 문장을 이어 쓴 문단이고, `처음 보낸 요청`은 세 번 보낸 요청 가운데 첫 번째입니다.

| 항목 | 이 도구가 없는 프로젝트 | 이 도구를 설치한 프로젝트 |
| --- | --- | --- |
| 답변 길이 합계 | 29,919자 | 15,149자 |
| 평가 입력이 정한 길이를 넘은 답변 | 30개 중 28개 | 30개 중 15개 |
| 평가 입력의 조건을 모두 지킨 답변 | 30개 중 0개 | 30개 중 9개 |
| 검사기가 오류를 찾은 답변 | 30개 중 30개 | 30개 중 0개 |
| 검사기가 이름표 문단, 계산식, 수치 나열, 긴 괄호를 찾은 답변 | 30개 중 21개 | 30개 중 0개 |
| 판정 model이 글만 읽고 맞힌 질문 | 60개 중 53개 | 60개 중 54개 |
| 답을 찾으려면 읽어야 하는 글자 수의 중앙값 | 313자 | 226자 |
| 처음 보낸 요청에서 답변 하나에 든 평균 비용 | $0.072 | $0.161 |
| 답변 하나를 받는 데 걸린 평균 시간 | 11.0초 | 11.1초 |

이 도구의 기본 말투는 합니다체이므로 검사기는 해요체 어미를 오류로 잡습니다. 이름표나 문장 뒤에 쓴 콜론도 오류로 잡습니다. 이 도구가 없는 프로젝트의 답변 30개 가운데 27개에는 해요체 어미가, 23개에는 콜론이 있었습니다. 따라서 `검사기가 오류를 찾은 답변`의 차이는 글의 품질보다 말투와 표기의 차이를 보여 줍니다.

같은 요청에 대한 두 프로젝트의 답변을 한 쌍으로 묶고, 판정 model에게 30쌍을 비교하게 했습니다. 쌍마다 두 글의 순서를 맞바꿔 두 번 비교하게 하고, 두 번 모두 같은 글을 골랐을 때만 그 글을 고른 것으로 집계했습니다. 나머지는 비슷한 것으로 집계했습니다.

| 비교한 입장 | 이 도구가 없는 프로젝트의 글을 고른 쌍 | 비슷하다고 본 쌍 | 이 도구를 설치한 프로젝트의 글을 고른 쌍 |
| --- | --- | --- | --- |
| 받는 사람 입장 | 16쌍 | 13쌍 | 1쌍 |
| 글을 부탁한 사람 입장 | 3쌍 | 12쌍 | 15쌍 |

받는 사람 입장에서는 이 도구가 없는 프로젝트의 글이 더 많이 선택됐습니다. 그 글을 고른 16쌍 가운데 12쌍에서 판정 model은 제목, 소제목, 굵은 글씨, 표 덕분에 할 일이나 결론을 빨리 찾을 수 있다고 적었습니다. 개발 질문에서 그 글을 고른 네 쌍에서는 모두 SQL이나 구현 방법까지 설명한 점을 이유로 들었습니다. 이 도구는 짧은 업무 글에 서식을 적게 쓰고 묻지 않은 구현 방법은 쓰지 않게 합니다. 이 규칙이 판정 model의 선택에 영향을 준 것으로 보입니다.

글을 부탁한 사람 입장에서는 이 도구를 설치한 프로젝트의 글이 더 많이 선택됐습니다. 그 글을 고른 15쌍 가운데 10쌍에서는 글 뒤에 덧붙인 설명이 없거나 짧아 그대로 보낼 수 있다고 적었습니다. 판정 model이 적은 이유는 생성형 AI가 읽고 분류했습니다.

측정 조건은 [설치 전후 비교](#설치-전후-비교)에 적은 것과 같습니다. 요청을 보낼 때마다 새 session을 열었고, 사용자 설정과 MCP server는 불러오지 않았습니다. 요청 10가지는 측정하기 전까지 skill과 규칙을 수정하는 데 사용하지 않았습니다.

요청이 10가지뿐이고 측정한 model도 하나이므로 다른 분야의 글이나 다른 model에서는 결과가 다를 수 있습니다. 글을 평가하는 model이 긴 글을 사람보다 더 많이 고른다는 [연구](https://arxiv.org/abs/2506.05339)도 있습니다.

측정한 뒤에 skill과 검사 규칙을 수정하고 콜론 규칙을 추가했지만 전체 측정을 다시 하지는 않았습니다. 위 답변은 모두 수정하기 전에 받은 것입니다. 다만, `검사기가`로 시작하는 두 행은 저장해 둔 답변에 수정한 규칙을 적용해 다시 집계했습니다. `검사기가 오류를 찾은 답변`의 `30개 중 0개`는 측정한 답변을 보고 정한 예외를 적용한 수치입니다. 예외를 적용하지 않으면 `제목:` 뒤에 문장을 쓴 답변 1개가 오류로 집계됩니다. 자세한 내용은 [제약](docs/limits.md#평가)에 있습니다.

같은 요청을 이전 버전(v0.8.3)을 설치한 프로젝트에도 보냈습니다. 답변 길이의 합계는 이전 버전이 22,147자, 새 버전이 15,149자였습니다. 처음 보낸 요청에서 답변 하나에 든 평균 비용은 이전 버전의 $0.256에서 $0.161로 감소했습니다. 판정 model은 받는 사람 입장에서 이전 버전의 글을 13쌍, 새 버전의 글을 7쌍에서 골랐습니다. 글을 부탁한 사람 입장에서는 새 버전의 글을 9쌍, 이전 버전의 글을 6쌍에서 골랐습니다.

측정을 다시 실행하는 명령은 [재실행 방법](docs/examples.md#재실행-방법)에 있습니다. 답변이 매번 달라지므로 다시 실행하면 수치도 달라집니다.

## 동작 원리

```mermaid
flowchart LR
  prompt["사용자 prompt"] --> ups["UserPromptSubmit hook"]
  ups -- "skill과 작성 agent 안내" --> claude["Claude"]
  skill["korean-rewrite skill"] --> claude
  guide["output style"] --> claude
  claude -- "메모" --> writer["korean-writer agent"]
  writer -- "완성한 글" --> claude
  claude -- "답변의 문단" --> mod["답변 확인 mod"]
  mod -- "확인한 문단" --> screen["화면"]
  claude -- "파일, commit, PR" --> pre["PreToolUse hook"]
  commit["git commit"] --> msg["commit-msg hook"]
  mod --> engine["낱말 치환과 검사기"]
  pre --> engine
  msg --> engine
  rules["규칙 문서"] --> engine
  claude -- "요청을 마칠 때" --> review["검토 model"]
  review -- "어색한 표현" --> claude
```

Claude가 한국어를 쓰기 전에 hook이 `korean-rewrite` skill을 호출하게 합니다. Skill에는 작성 순서, 용어, 수정한 예가 들어 있습니다. 파일, commit 메시지, PR과 issue 글에 한글을 한 번에 200자 이상 쓰려고 하면 hook이 그 글을 `korean-writer` agent에게 맡기게 합니다. 이 agent는 작업 과정을 모르고 Claude가 넘긴 메모만 보고 씁니다. 작업 경위가 글에 섞이지 않게 하기 위해서입니다.

답변은 mod가 문단마다 검사한 뒤 표시합니다. 문제가 있는 문단은 mod가 앞 대화를 아는 Claude를 한 번 더 호출해 수정하게 합니다. 다만, 수정한 문단에 원래 없던 수치나 코드가 들어갔으면 수정하기 전의 문단을 표시합니다. 문제가 없던 문장이나 완료하지 못한 일을 알리는 말이 누락됐을 때도 같습니다. 파일, commit 메시지, PR과 issue 글은 저장하거나 올리기 직전에 hook이 검사하고, 오류가 있으면 차단합니다.

요청을 마치면 검토 model이 그 요청에서 쓴 글을 background에서 다시 읽습니다. 파일, commit 메시지, PR과 issue 글에 대한 지적은 바로 Claude에게 전달되고, 답변에 대한 지적은 다음 요청 때 전달됩니다.

자세한 내용은 [동작 원리](docs/how-it-works.md)에 있습니다.

## 구조

| 구성 요소 | 내용 | 이 repository의 경로 | 설치한 프로젝트의 경로 |
| --- | --- | --- | --- |
| `korean-rewrite` skill | 작성 순서, 용어, 수정한 예 | `skill/korean-rewrite/` | `.claude/skills/korean-rewrite/` |
| `korean-style` skill | 검사 규칙을 확인하고 어색한 표현의 원인을 찾는 방법 | `skill/korean-style/` | `.claude/skills/korean-style/` |
| Output style | 말투와 기본 원칙 | `output-styles/korean-style.md` | `.claude/output-styles/korean-style.md` |
| `korean-writer` agent | 메모만 보고 글을 쓰는 agent | `agents/korean-writer.md` | `.claude/agents/korean-writer.md` |
| 답변 확인 mod | 답변을 문단마다 확인한 뒤 표시하는 plugin | `plugin/korean-answer/`, `scripts/answer.mjs` | `.claude/skills/korean-answer/`, `.korean-style/scripts/answer.mjs` |
| 규칙 문서 | 검사할 표현, 자동으로 변경할 낱말, 규칙의 등급 | `docs/rules.md` | `.korean-style/rules.md` |
| 검사기 | 규칙 문서대로 글을 검사하는 프로그램 | `scripts/check-korean.mjs`, `scripts/lib/` | `.korean-style/scripts/` |
| Claude Code hook | Skill 호출을 안내하고 글을 검사하는 script | `scripts/hooks/` | `.korean-style/scripts/hooks/`, `.claude/settings.json` |
| Git hook | Commit 메시지를 검사하는 script | `scripts/hooks/commit-msg.mjs` | `.korean-style/scripts/hooks/commit-msg.mjs`, `.git/hooks/commit-msg` |
| `doctor` | 설치 상태를 확인하는 script | `scripts/doctor.mjs` | `.korean-style/scripts/doctor.mjs` |

규칙 문서와 프로젝트 설정은 commit해서 팀이 함께 사용합니다. 나머지 파일은 설치 script가 `.gitignore`에 추가합니다. 따라서 repository를 clone한 팀원도 설치 명령을 한 번 실행해야 합니다.

## 제약

- 검사기는 규칙 문서에 적힌 표현만 찾습니다. 사실이 맞는지, 공개하면 안 되는 정보가 있는지는 확인하지 못합니다.
- 규칙 문서에 없는 용어는 skill의 지시에 따라 Claude가 판단하므로 분야에 맞지 않는 단어가 남을 수 있습니다.
- Claude Code 버전이 2.1.287보다 낮거나 `claude -p`를 `--plugin-dir .claude/skills/korean-answer` 없이 실행하면 mod가 동작하지 않습니다. 이때는 답변을 마친 뒤에 Stop hook이 검사하므로, 다시 쓴 답변이 원래 답변 아래에 표시됩니다.
- 검토 model은 어색한 표현을 모두 찾지는 못합니다.
- 답변을 문단 단위로 표시하므로 첫 글자가 나타나기까지 시간이 더 걸립니다.

나머지 제약은 [제약](docs/limits.md)에 있습니다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [설치와 사용](docs/usage.md) | 설치 option, 설치되는 파일, 사용 방법, 규칙 변경, 재설치와 팀 공유, 제거, 문제 해결 |
| [동작 원리](docs/how-it-works.md) | Hook과 mod가 언제 무엇을 검사하고 오류가 있으면 어떻게 하는지, 검사기가 글을 처리하는 순서 |
| [검사 규칙](docs/rules.md) | 규칙 목록, 오류와 경고를 구분한 근거 |
| [한국어 작성 원칙](docs/writing.md) | Skill이 따르는 원칙과 출처 |
| [제약](docs/limits.md) | 이 도구로 할 수 없는 일 |
| [설치 전후 예시](docs/examples.md) | 측정에 사용한 요청 10가지의 답변과 차이, 측정을 다시 실행하는 방법 |

## 기여 방법

- Bug와 제안은 [Issues](https://github.com/nerdkim/korean-rewrite/issues)에 남겨 주십시오. Pull request도 환영합니다.
- 작업 지침은 `CLAUDE.md`에 있습니다. `AGENTS.md`와 `GEMINI.md`는 이 파일을 가리키는 symlink입니다.
- 검사 규칙은 `docs/rules.md`에, 작성 규칙은 `skill/korean-rewrite/`에, 근거와 출처는 `docs/writing.md`에 있습니다.
- 동작을 변경하면 `test/`에 회귀 test를 추가해 주십시오. 검사기가 잡으면 안 되는 문장도 test에 넣고, 같은 commit에서 README와 `docs/`의 설명도 수정해 주십시오.
- Commit하기 전에 `npm run gate`를 실행해 통과시켜 주십시오. GitHub Actions도 push와 pull request마다 여러 Node.js 버전에서 같은 명령을 실행합니다.
- 실제 model로 하는 평가는 유료 API를 사용하므로 `npm run eval -- --run`으로 따로 실행합니다. 결과는 `.eval/`에 두고 commit하지 않습니다.
- 이 repository를 Claude Code로 열면 `scripts/hooks/`의 hook이 바로 실행되므로 수정한 규칙이 어떻게 동작하는지 확인할 수 있습니다.
- README의 비교 이미지는 `npm run compare`로 만듭니다. 이 명령에 필요한 option은 [재실행 방법](docs/examples.md#재실행-방법)에 있습니다.

npm 명령은 다음과 같습니다.

| 명령 | 하는 일 |
| --- | --- |
| `npm run gate` | 자체 검사, 규칙 문서 검사, 전체 파일 검사, test를 차례로 실행합니다. |
| `npm run self-check` | 검사기와 설치 script의 자체 검사만 실행합니다. |
| `npm test` | `test/`의 test만 실행합니다. |
| `npm run check` | 이 repository의 파일을 모두 검사기로 검사합니다. |
| `npm run rules` | 검사기가 읽은 규칙 문서의 경로와 설정 값을 출력합니다. |
| `npm run doctor` | 설치 상태를 확인합니다. |
| `npm run install-to -- --target <경로>` | 이 repository의 작업 중인 파일을 다른 프로젝트에 설치합니다. |
| `npm run eval` | `-- --run`은 평가 입력을 실제 model에 보내고 `-- --judge <결과 directory>`는 저장한 답변을 판정 model에게 읽게 합니다. `-- --summary <결과 경로>`는 저장한 결과를 집계합니다. |
| `npm run compare` | 두 답변을 비교하는 이미지를 만듭니다. |

## 라이선스

[MIT](LICENSE)
