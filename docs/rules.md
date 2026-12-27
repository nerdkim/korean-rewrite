# 검사 규칙

검사기가 찾는 표현과 규칙을 변경하는 방법을 설명합니다. 글이 차단됐으면 검사 결과의 대괄호 안에 적힌 규칙 이름을 [보고에 나오는 규칙 이름](#보고에-나오는-규칙-이름) 표에서 찾습니다. 다음 명령으로도 그 규칙을 설명한 줄을 볼 수 있습니다.

```sh
node .korean-style/scripts/check-korean.mjs --explain heading-form
```

규칙을 정한 근거와 출처는 [이 도구의 repository](https://github.com/nerdkim/korean-rewrite)의 `docs/writing.md`에 있습니다. 검사기가 찾지 못하는 표현은 `.korean-style/docs/limits.md`에 있습니다. 이 도구의 repository에서는 명령과 문서의 경로에서 `.korean-style/`을 뺍니다.

## 규칙 변경 방법

기본 규칙을 사용하는 프로젝트에는 규칙 문서(`.korean-style/rules.md`)가 없습니다. 이때 검사기는 함께 설치된 기본 규칙(`.korean-style/docs/defaults.md`)을 읽습니다. 규칙을 변경하려면 먼저 기본 규칙을 복사해 규칙 문서를 만듭니다. `--register`를 붙여 `해요체`나 `혼용`으로 설치한 프로젝트에는 규칙 문서가 이미 있으므로 복사하지 않습니다.

```sh
cp .korean-style/docs/defaults.md .korean-style/rules.md
```

1. 규칙 문서의 `korean-style-rules` 블록에서 값을 수정합니다. 키의 뜻은 [키 설명](#키-설명)에, 값을 적는 형식은 [설정](#설정)에 있습니다.
2. `node .korean-style/scripts/check-korean.mjs --target doc --text "<문장>"`으로 찾아야 할 문장과 통과해야 할 문장을 하나씩 검사합니다.
3. 규칙 문서를 commit합니다. 변경한 규칙은 Claude Code를 재시작하지 않아도 다음 요청부터 적용됩니다.

| 변경 내용 | 수정 방법 |
| --- | --- |
| 오류를 경고로 변경 | `advisory-rules`에 규칙 이름을 추가합니다. |
| 경고를 오류로 변경 | `advisory-rules`에서 규칙 이름을 삭제합니다. |
| 답변에서도 오류로 보고 | `chat-advisory-rules`에서 규칙 이름을 삭제합니다. |
| 규칙 해제 | 찾을 말을 적은 키로 시작하는 줄을 모두 삭제하고, `max-`로 시작하는 한도 키에는 0을 적습니다. 다르게 해제하는 키는 [키 설명](#키-설명)에 표시했습니다. |
| 말투 변경 | `--register 해요체`처럼 말투를 붙여 설치 명령을 실행합니다. `register` 값만 수정하면 skill과 output style의 말투 지시는 변경되지 않습니다. |

규칙 문서가 있으면 검사기는 기본 규칙 대신 이 문서만 읽습니다. 따라서 사용할 규칙의 줄은 수정하지 않았더라도 모두 남겨 둡니다.

규칙 문서는 업데이트해도 변경되지 않으므로 새로 추가된 규칙이 동작하지 않습니다. 다만, `answer-gate`처럼 코드에 기본값이 있는 키는 규칙 문서에 없어도 기본값으로 동작합니다. 새 기본 규칙으로 교체하려면 `--force`를 붙여 설치 명령을 실행합니다. 원래 문서는 `.korean-style/rules.backup-*.md`에 backup됩니다. 말투가 합니다체인 프로젝트에서는 규칙 문서가 삭제되므로, 계속 사용할 값이 있으면 위와 같은 방법으로 규칙 문서를 다시 만든 뒤 옮겨 적습니다. 설치 명령은 이 도구 repository의 `docs/usage.md`에 있습니다.

하위 directory에 규칙 문서를 따로 두면 그 directory의 파일은 그 문서로 검사합니다. 규칙 문서를 찾는 순서는 이 도구 repository의 `docs/how-it-works.md`에 있습니다.

이 도구의 repository에서는 이 문서를 직접 수정합니다. 찾아야 할 문장과 통과해야 할 문장을 test에 추가하고 `npm run gate`를 실행합니다.

## 오류와 경고

오류는 프로젝트가 정한 표기나 말투에 맞지 않는 표현입니다. 오류가 있으면 파일 쓰기와 commit이 차단되므로 수정해야 합니다. 경고는 정상 문장에도 나올 수 있는 표현이므로 작업을 차단하지 않습니다. 문맥에 맞으면 그대로 두고, 경고를 없애려고 자연스러운 표현을 변경하거나 한 뜻의 문장을 나누지 않습니다.

| 글 | 검사 범위와 처리 |
| --- | --- |
| 새 파일, commit 메시지, PR과 issue에 올리는 글 | 글 전체를 검사하고 오류가 있으면 차단합니다. |
| 기존 파일 | 이번 편집으로 새로 발생한 오류만 차단합니다. 원래 있던 오류는 `check-korean.mjs --all`로 찾습니다. |
| 질문, 계획, 파일 설명, agent에게 주는 prompt | Claude가 도구에 넘기는 글입니다. 오류가 있으면 도구 호출을 차단합니다. |
| 답변 | 표시하기 전에 문제가 있는 문단을 Claude에게 수정하게 합니다. 그래도 오류가 남으면 답변을 마칠 때 실행되는 Stop hook이 한 번 다시 쓰게 합니다. |

오류로 보고할지 경고로 보고할지는 두 키로 정합니다. `advisory-rules`에 적은 규칙은 모든 글에서 경고입니다. `chat-advisory-rules`에 적은 규칙은 답변과 도구에 넘기는 글에서만 경고이고 파일, commit 메시지, PR과 issue에서는 오류입니다. 답변에는 사용자가 준 글이나 일반 독자에게 보낼 초안이 섞일 수 있는데 검사기가 이를 구별하지 못하기 때문입니다. 두 키에 없는 규칙은 모두 오류입니다.

검사하지 않거나 일부 규칙만 적용하는 글은 다음과 같습니다.

- 인라인 코드는 검사하지 않습니다. 코드 블록에는 emoji를 제외한 금지 문자, 말투, 외래어 표기, 오타, 생성 표시처럼 일부 규칙만 적용합니다. 명령의 실행 결과가 든 블록에서는 금지 문자와 생성 표시만 찾습니다.
- 문서에서 `<!-- korean-style-quote -->` 줄과 `<!-- /korean-style-quote -->` 줄 사이에 넣은 글은 검사하지 않습니다. 답변과 commit 메시지에서는 이 구간도 검사합니다.
- 소스 파일에서는 주석만 검사합니다.
- `skip-globs`에 적은 경로의 파일은 검사하지 않습니다.

검사 명령은 오류가 있으면 종료 코드 1, 경고만 있으면 0으로 끝납니다. `--strict`를 붙이면 경고만 있어도 1로 끝납니다. 규칙 문서를 읽지 못하면 검사 명령은 종료 코드 1로 끝나고, hook은 금지 문자와 생성 표시 같은 일부 규칙만 검사합니다. 원인은 `node .korean-style/scripts/doctor.mjs`로 확인합니다.

## 말투와 호칭

한 글에서 말투가 섞이지 않도록 문장 끝의 어미를 검사합니다. 기본 말투는 합니다체이므로 `확인했어요`처럼 해요체로 끝난 문장은 `wrong-register` 오류입니다. 해요체 프로젝트에서는 `확인했습니다`처럼 `니다`로 끝난 문장을 찾고, 혼용 프로젝트에서는 말투를 검사하지 않습니다. 따옴표로 인용한 글과 `안녕하세요`처럼 `imperative-exempt`에 적은 말은 통과합니다.

답변, 질문, 계획, 파일 설명에서는 사용자를 대하는 표현도 검사합니다. `확인하십시오`처럼 명령하는 문장은 `imperative-to-human` 오류이며 `확인해 주십시오`로 수정합니다. `당신`은 `banned-address` 오류이며 생략하거나 사용자가 알려 준 호칭으로 수정합니다.

## 금지 문자와 생성 표시

가운뎃점, 줄표, en dash, emoji, 한자, 가나, 전각 괄호, 깨진 글자를 산문에 쓰면 `banned-char` 오류입니다. 가운뎃점과 줄표는 한글 맞춤법이 허용하는 부호이지만, 이 도구는 쉼표를 쓰거나 문장을 나누는 것을 기본값으로 정했습니다. 문자 자체를 설명해야 하면 백틱으로 감쌉니다.

찾을 문자는 `banned-char` 키에 `middot`, `em-dash`, `en-dash`, `emoji`, `hanja`, `kana`, `fullwidth-paren`, `broken-char`라는 이름으로 적습니다.

Claude Code가 commit 메시지와 PR 설명에 붙이는 `Generated with Claude Code`, `noreply@anthropic.com` 같은 생성 표시는 `ai-attribution` 오류입니다. 생성 표시를 허용하려면 `banned-attribution`의 값을 비웁니다.

## IT 용어 표기

개발자가 읽는 글에서는 IT 용어를 영어로 씁니다. 한글 표기는 회사마다 다르고, 영어로 쓰면 문서의 용어가 명령이나 오류 메시지와 같아지기 때문입니다. 업계의 공통된 관행이 아니라 이 도구가 정한 기본값이므로 프로젝트에 맞지 않으면 변경합니다. `파일`, `버전`, `데이터`처럼 목록에 없는 말은 한글로 써도 됩니다.

- `transliteration`은 `커밋`, `서버`처럼 영어를 소리대로 적은 음차를 오류로 보고합니다. 답변에서는 경고입니다.
- `ambiguous-transliteration`은 `리뷰`, `패치`처럼 일상에서도 쓰는 음차를 경고로 보고합니다.
- `loose-translation`은 `저장소`, `배포`처럼 한국어로 옮긴 IT 용어를 경고로 보고합니다.

`나머지`의 `머지`나 `1분기`의 `분기`처럼 다른 낱말에 든 글자와 따옴표로 인용한 글은 통과합니다. `카카오 로그인`처럼 음차가 든 제품 이름은 `term-exempt`에 적으면 통과합니다.

웹 페이지와 이용자 공지처럼 일반 독자가 읽는 글에는 `transliteration`, `ambiguous-transliteration`, `loose-translation`, `business-term`, `colon`을 적용하지 않습니다. 이런 글은 `general-reader-globs`에 파일 경로를 적거나 문서에 `<!-- korean-style: general-reader -->` 줄을 넣어 지정합니다.

IT 용어를 한글로 쓰려면 `banned-transliteration`, `ambiguous-transliteration`, `banned-translation`으로 시작하는 줄을 모두 삭제합니다. 규칙을 변경해도 skill과 output style의 지시는 변경되지 않으므로, 프로젝트의 `CLAUDE.md`에도 IT 용어를 한글로 쓰라고 적습니다.

## 첫머리의 영어 낱말과 금액 표기

`commit하기 전에`처럼 문장, 제목, 목록 항목, 표 칸을 소문자 영어 낱말로 시작하면 `lowercase-start` 오류이며 답변에서는 경고입니다. `Commit하기 전에`로 수정합니다. 경로, 식별자, `macOS`처럼 대문자가 섞인 이름은 통과합니다. `npm`처럼 항상 소문자로 쓰는 이름은 `lowercase-start-exempt`에 적습니다.

`0.095달러`처럼 숫자 뒤에 통화 단위를 붙인 금액은 `currency-notation` 오류이며 답변에서는 경고입니다. `$0.095`로 수정합니다. `1억 달러`처럼 숫자와 단위 사이에 다른 글자가 있거나 `미국 달러`처럼 숫자가 없는 말은 통과합니다.

## 제목 형식

`다시 설치하기`, `쓰는 법`, `설치하면 바뀌는 것`처럼 동사를 명사처럼 쓴 꼴로 끝나는 제목은 `heading-form` 오류이며 답변에서는 경고입니다. `재설치`, `사용 방법`, `설치 후 변경 사항`처럼 명사구로 수정합니다. 제목을 업무 문서의 형식으로 통일하는 규칙이며 맞춤법과는 관계없습니다.

검사기는 제목 끝의 글자를 `heading-form-endings`에 적은 꼴과 비교합니다. `기`로 끝나는 제목을 모두 찾으면 `측정 주기`도 걸리므로 찾을 꼴만 적습니다. 목록에 없는 동사를 찾으려면 이 키에 추가합니다.

- `-기` 꼴 41가지는 `-하기`, `-되기`, `-시키기`, `-보기`, `-쓰기`, `-묻기`, `-고르기`, `-맡기기`, `-바꾸기`, `-옮기기`, `-다듬기`, `-달기`, `-만들기`, `-고치기`, `-읽기`, `-찾기`, `-끄기`, `-켜기`, `-넣기`, `-지우기`, `-없애기`, `-줄이기`, `-늘리기`, `-좁히기`, `-다루기`, `-남기기`, `-합치기`, `-맞추기`, `-붙이기`, `-받기`, `-보내기`, `-가져오기`, `-불러오기`, `-배우기`, `-익히기`, `-비우기`, `-돌리기`, `-띄우기`, `-잡기`, `-풀기`, `-올리기`입니다.
- 관형형 꼴 6가지는 `-는 법`, `-ㄴ 것`, `-ㄹ 것`, `-ㄹ 때`, `-ㄴ 일`, `-ㄹ 일`입니다.

`heading-form-exempt`에 적은 낱말은 통과합니다. 예외 기본값은 27개입니다.

- `글쓰기`, `띄어쓰기`, `받아쓰기`, `들여쓰기`, `내어쓰기`, `가로쓰기`, `세로쓰기`, `더하기`, `빼기`, `곱하기`, `나누기`, `끝말잇기`, `보물찾기`, `몸풀기`, `본보기`, `돋보기`, `즐겨찾기`, `길찾기`, `붙여넣기`, `미리보기`는 제목이 이 낱말로 끝나면 통과합니다.
- 기본값의 `_` 낱말은 `_보기`, `_읽기`, `_쓰기`, `_가져오기`, `_불러오기`, `_내려받기`, `_내보내기`입니다. 앞에 `_`를 붙인 낱말은 제목이 그 낱말 하나일 때만 통과합니다. 예를 들어 `## 내려받기`는 통과하고 `## 1. 프로그램 내려받기`는 통과하지 않습니다.

## 콜론

`검증: 통과`처럼 이름표나 문장 뒤에 콜론을 붙이면 `colon` 오류입니다. `검증을 통과했습니다`처럼 문장으로 수정합니다. 한글 맞춤법은 표제 뒤의 콜론을 허용합니다. 그러나 이름표 뒤에 내용만 적으면 누가 무엇을 했는지 드러나지 않으므로, 이 도구는 문장으로 쓰는 것을 기본값으로 정했습니다.

시각, 비율, URL, 코드, 인용한 글, commit 제목의 `feat:`에 쓴 콜론은 통과합니다. `일시: 1월 8일 14:00`처럼 `colon-exempt`에 적은 이름표 뒤에 값만 적은 줄도 통과합니다. 다만, `문의: 총무팀으로 연락해 주십시오.`처럼 이름표 뒤에 문장을 적으면 오류입니다. 답변에서는 사용자가 요청에 콜론을 붙여 쓴 이름표를 그대로 쓸 수 있습니다. Agent에게 주는 prompt에서는 콜론을 검사하지 않습니다.

답변, commit 메시지, PR과 issue에서는 줄 끝의 콜론을 자동으로 삭제하거나 마침표로 변경합니다. 콜론을 검사하지 않으려면 `colon-exempt`로 시작하는 줄을 모두 삭제합니다. 값만 비우면 예외 없이 검사합니다.

## 번역투

번역투는 외국어 문장의 낱말과 구조를 그대로 따라 쓴 표현입니다. 정상 문장에도 나올 수 있는 표현은 경고로, 정상 쓰임이 없는 표현은 오류로 보고합니다.

- `translationese`는 `진행을 통해`, `것이 가능합니다`, `사용자에 의해` 같은 구절과 `왜` 하나만 적은 제목을 경고로 보고합니다. `요청에 대한 응답`, `VPN을 통해 접속합니다`, `법에 의해` 같은 정상 용법은 통과합니다.
- `literal-verb`는 영어 동사를 그대로 옮긴 말을 경고로 보고합니다. `test를 더했습니다`는 `test를 추가했습니다`로, `skill을 부릅니다`는 `skill을 호출합니다`로 수정합니다. `담당자를 불렀습니다`처럼 목적어가 다르면 통과합니다.
- `calque`는 `비멱등`, `응답 모양`처럼 영어를 낱말 단위로 옮겨 만든 말을 오류로 보고합니다. `멱등하지 않은`, `응답 형식`으로 수정합니다.
- `double-passive`는 `보여집니다` 같은 이중 피동을 오류로 보고합니다. `보입니다`로 수정합니다.

## 상황에 맞는 용어와 실무 표현

`business-term`은 보고서와 계약 검토 의견에 맞지 않는 일상어를 경고로 보고합니다. `배상할 돈`은 `손해배상금`으로 수정합니다. 문맥에 따라 정확한 용어가 다르므로 자동으로 변경하지 않고 후보만 보여 줍니다.

`고치다`, `바꾸다`, `막다` 같은 동사는 보고하지 않고 `수정하다`, `변경하다`, `차단하다`처럼 회사에서 쓰는 표현으로 자동 변경합니다. 파일에 쓴 동사는 변경하지 않습니다. 대신 쓸 말이 하나인 동사는 `work-expressions`에, 함께 쓴 말에 따라 달라지는 동사는 `work-expression-contexts`에 적습니다. 변경된 말이 문장에 어울리지 않으면 그 구절이나 목적어를 `work-expression-exempt`에 추가합니다.

### 함께 쓴 말에 따른 치환

`work-expression-contexts`에는 다음 형식으로 적습니다. 함께 쓴 말이 여러 개이면 `|`로 나누고, 숫자가 올 자리에는 `#`을 적습니다. `을`로 적으면 `를`도, `이`로 적으면 `가`도 찾습니다.

| 형식 | 적용 조건 | 예 |
| --- | --- | --- |
| `앞말>을 동사=대신 쓸 말` | 앞말이 동사의 목적어입니다. | `token>을 바꾸다=교체하다` |
| `앞말>이 동사=대신 쓸 말` | 앞말이 동사의 주어입니다. | `기간>이 늘다=연장되다` |
| `앞말>표현=대신 쓸 말` | 앞말이 표현 바로 앞에 있습니다. | `#일>안으로=내로` |
| `표현<뒷말=대신 쓸 말` | 뒷말이 표현 바로 뒤에 있습니다. 동사에는 사용할 수 없습니다. | `만료가<#일=만료일이` |
| `표현=대신 쓸 말` | 위 조건에 맞는 항목이 없습니다. | `막다=차단하다` |

여러 항목에 맞으면 먼저 적은 항목을 적용합니다. `눈|귀>을 막다=`처럼 `=` 뒤를 비우면 변경하지 않습니다.

어간이 한 글자인 동사를 조건 없이 적으면 다른 낱말까지 변경될 수 있습니다. 예를 들어 `사다=구매하다`만 적으면 `삼 일 뒤`가 `구매 일 뒤`로 변경됩니다. 이런 동사는 `노트북>을 사다=구매하다`처럼 앞말 조건을 붙여 적습니다. `돕다`, `짓다`, `묻다`처럼 불규칙하게 활용하는 동사는 일부 활용형을 찾지 못합니다.

## 격식 있는 문어체

다음 네 규칙은 맞춤법이 아니라 문체를 확인하므로 경고로 보고합니다.

- `hanja-word`는 `익일`, `금번`, `본 문서` 같은 관공서 문투를 찾습니다. `다음 날`, `이번`, `이 문서`로 수정합니다.
- `colloquial`은 `되게`, `근데`, `확인했구요` 같은 구어를 찾습니다. `매우`, `그런데`, `확인했고요`로 수정합니다.
- `formal-word`는 문서에 더 알맞은 말이 있는 낱말을 찾습니다. 기본값은 `날수` 하나이며 `일수`로 수정합니다.
- `native-verb`는 더 분명한 말로 쓸 수 있는 동사와 형용사를 찾습니다. `오류가 났습니다`는 `오류가 발생했습니다`로, `두 값을 견주었습니다`는 `두 값을 비교했습니다`로 수정합니다. `성능이 나빠졌습니다`는 `성능이 저하됐습니다`처럼 무엇이 어떻게 달라졌는지 밝혀 씁니다.

`차이가 났습니다`, `앞에서 본 문서`, `건강에 나쁩니다`처럼 뜻이 다른 표현은 통과합니다. 잘못 찾은 구절은 `term-exempt`에 추가합니다.

## 읽기 어려운 구성

한 번에 이해하기 어렵고, 사람이 쓴 글보다 Claude의 답변에 자주 나오는 구성을 경고로 보고합니다.

- `inline-formula`는 `3시간 x $2 = $6`처럼 답이나 금액이 든 계산식을 찾습니다. 결과만 씁니다. `3 x 3`처럼 크기를 적은 식은 통과합니다.
- `figure-crowding`은 수치가 세 개를 넘는 문장을 찾습니다. 결정에 필요한 수치만 남기거나 표로 옮깁니다. 날짜, 시각, 버전, 번호는 수치에서 제외하고 `3~5분` 같은 범위는 수치 하나로 봅니다.
- `long-parenthesis`는 안에 든 글이 공백을 빼고 40자를 넘는 괄호를 찾습니다. 괄호 안의 글은 별도의 문장으로 씁니다.
- `label-paragraph`는 `원인:` 같은 이름표 뒤에 두 문장 이상을 이어 쓴 문단을 찾습니다. 이름표를 삭제하고 문장으로 씁니다. 문서에서는 굵은 글씨로 이름을 붙인 목록 항목을 제외하고, 답변과 commit 메시지에서는 번호와 굵은 글씨로 이름을 붙인 항목만 제외합니다.

한도는 `max-figures-per-sentence`, `max-parenthesis-chars`, `max-label-sentences`에서 변경합니다.

## 쉼표, 문장 길이, 반복 표현

한국어 산문 문장의 쉼표와 길이, 같은 표현이 나오는 빈도를 확인합니다. 언어 model이 쓴 한국어 에세이에는 사람이 쓴 에세이보다 쉼표가 많았다는 연구가 있어 쉼표를 여러 규칙으로 확인합니다. 모두 경고이며, 문장을 무조건 짧게 나누라는 뜻이 아닙니다.

- `sentence-too-long`은 110자가 넘는 문장을 찾습니다.
- `comma-per-sentence`는 나열이 아닌 쉼표가 세 개 이상 든 문장을 찾습니다. 낱말을 세 개 이상 늘어놓은 쉼표와 같은 어미로 이어진 절의 쉼표는 나열로 봅니다.
- `comma-segment-length`는 쉼표로 나눈 구간이 여덟 어절을 넘는 문장을 찾습니다.
- `comma-after-conjunctive-adverb`는 `그러나,`처럼 접속 부사 바로 뒤에 찍은 쉼표를 찾습니다. 쉼표를 삭제합니다.
- `adverb-after-reason`은 `A입니다. B이기 때문입니다. 그래서 C입니다.`처럼 이유를 밝힌 문장 바로 뒤에서 `그래서`로 시작한 문장을 찾습니다. C의 근거가 A인지 B인지 분명하지 않으면 `B입니다. 그래서 A입니다. 따라서 C입니다.`로 순서를 변경합니다.
- `contrast-density`, `suffix-jeok-density`, `particle-ui-density`, `demonstrative-density`, `nominalization`, `comma-after-connective`는 같은 표현이 네 번 이상 나오고 한글 1,000자당 빈도가 한도를 넘을 때만 보고합니다. 나온 횟수가 적을수록 한도에 여유를 많이 둡니다.

## 답변의 인사와 제안

답변에 습관처럼 붙이는 칭찬, 인사, 제안을 오류로 보고합니다. 상대가 알아야 할 내용이 아니므로 삭제합니다.

- `flattery`는 `좋은 질문입니다`처럼 질문이나 지적을 칭찬하는 문장을 찾습니다.
- `filler`는 `도움이 되었기를 바랍니다` 같은 인사와 `기꺼이 도와드리겠습니다` 같은 머리말을 찾습니다.
- `offer`는 마지막 문단에서 `원하시면 test도 작성해 드리겠습니다`처럼 조건을 붙인 제안을 찾습니다. 조건 없이 묻는 `지금 deploy해 드릴까요?`와 사용자가 할 일을 알리는 `필요하면 다시 실행해 주십시오`는 통과합니다.

`filler`와 `offer`는 코드 블록, 따옴표로 인용한 글, 도구에 넘기는 글에는 적용하지 않습니다.

## Bot이 자신을 부르는 1인칭 표현

Bot이 사용자에게 보내는 메시지에 `제가 확인했습니다`처럼 bot 자신을 가리키는 말이 있으면 `self-reference` 오류입니다. 주어를 빼고 할 일과 결과만 씁니다. `문제가`, `제1조`, `제 역할`처럼 자신을 가리키지 않는 말은 통과합니다.

Claude Code hook은 이 규칙을 적용하지 않습니다. 검사 명령에 `--bot`을 붙이거나 코드에서 `checkText(글, 규칙, 'chat', { bot: true })`로 호출할 때만 적용합니다. `--bot`은 `--text`, `--stdin`, `--file`과 함께 사용합니다.

## 낱말 자동 치환

대신 쓸 말이 하나로 정해진 낱말은 오류로 보고하지 않고 코드가 변경합니다. 조사도 받침에 맞춰 변경하므로 `콘셉트를`은 `컨셉을`이 됩니다. 검사 명령은 `--fix`를 붙였을 때만 변경합니다.

- `auto-replace-rules`에 적은 규칙은 파일을 포함한 모든 글에서 낱말을 변경합니다. 기본값은 `loanword-spelling`, `required-spelling`, `known-typo`입니다.
- `message-replace-rules`에 적은 규칙은 답변, commit 메시지, PR과 issue, 질문, 파일 설명에서 낱말을 변경하고 파일에서는 변경하지 않습니다. 기본값은 `transliteration`, `work-expression`, `colon`입니다.

두 키에는 이 여섯 이름만 적을 수 있습니다. 글마다 변경하지 않는 부분은 다음과 같습니다.

| 글 | 변경하지 않는 부분 |
| --- | --- |
| 모든 글 | 코드, 인용한 글, URL, 이메일 주소, 파일 이름, `주식회사`나 `(주)`가 붙은 회사 이름 |
| 파일 | 이번 편집 전부터 있던 줄 |
| 답변 | 사용자가 요청에 쓴 표기, 개발 용어가 없는 답변에 쓴 `로그인` 같은 음차 |
| 계획, agent에게 주는 prompt | 글 전체 |
| Auto mode의 질문과 파일 설명 | 글 전체 |

언어 이름이 없거나 `text`, `markdown`으로 표시한 코드 블록에 한국어 글을 담으면 사용자가 복사해 쓸 글로 보고 변경합니다. 글을 다듬어 달라는 요청(`wording-requests`)이나 일반 독자가 읽을 글을 써 달라는 요청(`general-reader-requests`)에 답할 때는 음차, 실무 표현, 콜론을 변경하지 않습니다.

팀에서 정한 표기는 `required-spelling`에 `홈페이지=웹사이트`처럼 추가합니다. 글자를 그대로 찾으므로 `차트=그래프`를 추가하면 `플로차트`도 `플로그래프`로 변경됩니다. 따라서 다른 낱말에 자주 들어가는 짧은 말은 추가하지 않습니다.

## 답변을 표시하기 전의 확인

답변 확인 mod는 답변을 화면에 표시하기 전에 문단마다 검사하는 Claude Code plugin입니다. 오류나 `answer-rewrite-rules`에 적은 규칙의 경고가 있으면 그 문단만 Claude에게 수정하게 합니다. 확인 방식은 `answer-gate`로 정합니다.

| 값 | 동작 |
| --- | --- |
| `rewrite` | 낱말을 변경하고 문제가 있는 문단을 수정하게 합니다. 기본값입니다. |
| `replace` | 낱말만 변경합니다. |
| `off` | 확인하지 않고 바로 표시합니다. |

수정하면서 원래 없던 수치가 추가되거나 코드, 실패한 결과, 확인할 일이 누락되면 수정하기 전의 문단을 표시합니다. 45초 내에 수정하지 못해도 마찬가지입니다. `answer-rewrite-max-hangul`보다 긴 문단과 도구를 호출하기 직전에 쓴 진행 보고의 마지막 문단에서는 낱말만 변경합니다.

Mod가 동작하지 않으면 답변을 표시한 뒤에 Stop hook이 검사합니다. Mod가 동작하는 조건은 이 도구 repository의 `docs/how-it-works.md`에 있습니다.

## Skill과 작성 agent 호출

Claude가 작성 규칙을 읽지 않고 쓴 글은 표현에 오류가 없어도 차단합니다.

- Session에서 `writing-skill`에 적은 skill을 호출하지 않고 한글을 20자 이상 쓰면 차단합니다. 답변은 한 번 다시 쓰게 합니다. 대화를 압축한 뒤 skill 본문이 context에 없으면 다시 호출해야 합니다.
- 요청에서 `writer-agent`에 적은 작성 agent를 호출하지 않고 파일, commit 메시지, PR과 issue에 한글을 200자 이상 쓰면 차단합니다. 작성 agent는 Claude가 넘긴 메모를 보고 글을 대신 쓰는 subagent입니다. 다른 subagent가 쓰는 글에는 요구하지 않습니다.

두 검사는 호출했는지만 확인하며, 같은 요청에서 두 번 차단한 뒤에는 통과시킵니다. 검사하지 않으려면 `writing-skill`이나 `writer-agent`의 값을 비웁니다. 답변도 작성 agent에게 맡기려면 `writer-agent-answer-min-hangul`에 0보다 큰 수를 적습니다. 다만, 답변이 늦게 표시됩니다.

## 검토 model

검사기는 목록에 적은 표현만 찾습니다. 그래서 Claude가 요청을 마치면 검토 hook이 그 요청에서 쓴 한국어를 `reviewer-model`에 적은 model에게 보내 어색한 표현을 찾게 합니다. 지적은 Claude에게 전달하며 작업을 차단하지 않습니다.

사용자가 쓴 문장, 코드 블록, `skip-globs`에 든 파일은 보내지 않습니다. 검토하지 않으려면 `reviewer-model`의 값을 비웁니다. 답변만 제외하려면 `reviewer-answer-min-hangul`에 0을 적습니다.

### 검토 model별 측정 결과

기본값은 `sonnet`입니다. `opus`는 번역투를 조금 더 찾지만 비용이 두 배가 넘습니다. `haiku`는 비용이 가장 낮지만 자연스러운 문장을 잘못 지적한 횟수가 가장 많습니다.

2026년 12월 23일에 Claude Code 2.1.354로 측정했습니다. 예문 31개를 묶음 5개로 나눠 model마다 세 번씩 보냈고, 표의 횟수는 세 번의 결과를 합산한 값입니다. 예문 가운데 17개는 자연스러운 문장이고 나머지에는 번역투, 보고서의 일상어, 필요 없는 내용이 들어 있습니다. 예문과 판단 기준은 이 도구 repository의 `test/fixtures/eval/reviewer.json`에 있습니다.

| 항목 | Sonnet | Opus | Haiku |
| --- | --- | --- | --- |
| 번역투 지적 | 24번 중 18번 | 24번 중 22번 | 24번 중 12번 |
| 보고서의 일상어 지적 | 12번 중 12번 | 12번 중 12번 | 12번 중 12번 |
| 필요 없는 내용 지적 | 6번 중 6번 | 6번 중 6번 | 6번 중 5번 |
| 자연스러운 문장에 대한 잘못된 지적 | 51번 중 0번 | 51번 중 2번 | 51번 중 8번 |
| 묶음 하나의 평균 비용 | $0.0106 | $0.0253 | $0.0016 |
| 응답 시간 중앙값 | 5.6초 | 7.4초 | 11.8초 |

검토 지시에는 예문에 나오는 `이외`와 `이슈가 존재합니다`를 지적하지 말라는 내용이 있습니다. 따라서 처음 보는 글에서는 결과가 다를 수 있습니다.

## 보고에 나오는 규칙 이름

아래 표의 등급에서 `답변`은 질문, 계획, 파일 설명도 가리킵니다. 다만, `filler`와 `offer`는 답변 본문에만 적용합니다.

| 규칙 | 등급 | 찾는 표현 | 관련 키 |
| --- | --- | --- | --- |
| `wrong-register` | 오류 | 프로젝트의 말투와 다른 어미로 끝난 문장입니다. 합니다체 프로젝트에서는 `확인했어요`를 찾습니다. | `register`, `banned-register-endings` |
| `imperative-to-human` | 답변에서만 오류 | `확인하십시오`처럼 읽는 사람에게 명령하는 문장입니다. `확인해 주십시오`로 씁니다. | `imperative-endings`, `imperative-exempt` |
| `banned-address` | 답변에서만 오류 | `당신`처럼 읽는 사람을 부르는 말입니다. 주어를 생략하거나 상대가 알려 준 호칭을 씁니다. | `banned-address` |
| `banned-char` | 오류 | 가운뎃점, 줄표, emoji, 한자, 가나처럼 산문에 쓰지 않는 문자와 깨진 글자입니다. | `banned-char` |
| `ai-attribution` | 오류 | `Generated with Claude Code`처럼 AI가 썼다고 알리는 생성 표시입니다. | `banned-attribution` |
| `transliteration` | 오류, 답변에서는 경고 | `커밋`처럼 영어를 소리대로 적은 IT 용어입니다. `commit`처럼 영어로 씁니다. | `banned-transliteration` |
| `ambiguous-transliteration` | 경고 | `리뷰`처럼 일상에서도 쓰는 음차입니다. 개발 용어로 썼으면 영어로 씁니다. | `ambiguous-transliteration` |
| `loose-translation` | 경고 | `배포`처럼 한국어로 옮긴 IT 용어입니다. 개발 용어로 썼으면 영어로 씁니다. | `banned-translation` |
| `lowercase-start` | 오류, 답변에서는 경고 | 문장, 제목, 목록 항목, 표 칸의 첫머리에 소문자로 시작한 영어 낱말입니다. `Commit`처럼 첫 글자를 대문자로 씁니다. | `lowercase-start-exempt` |
| `currency-notation` | 오류, 답변에서는 경고 | `0.095달러`처럼 숫자 뒤에 통화 단위를 붙인 금액입니다. `$0.095`로 씁니다. | `currency-symbols` |
| `loanword-spelling` | 오류 | `메세지`처럼 정해 둔 표기와 다른 외래어입니다. `메시지`로 씁니다. | `loanword-spelling` |
| `required-spelling` | 오류 | `스크린숏`처럼 팀이 정한 표기와 다른 말입니다. `스크린샷`으로 씁니다. | `required-spelling` |
| `known-typo` | 오류 | `됬습니다` 같은 오타입니다. | `known-typos` |
| `heading-form` | 오류, 답변에서는 경고 | `다시 설치하기`처럼 동사를 명사처럼 쓴 꼴로 끝나는 Markdown 제목입니다. `재설치`처럼 명사구로 씁니다. | `heading-form-endings`, `heading-form-exempt` |
| `colon` | 오류 | `검증: 통과`처럼 이름표나 문장 뒤에 붙인 콜론입니다. `검증을 통과했습니다`처럼 문장으로 씁니다. | `colon-exempt` |
| `calque` | 오류 | `비멱등`처럼 영어를 낱말 단위로 옮겨 만든 말입니다. `멱등하지 않은`으로 씁니다. | `calques` |
| `double-passive` | 오류 | `보여집니다`처럼 피동을 겹쳐 쓴 말입니다. `보입니다`로 씁니다. | `double-passive` |
| `translationese` | 경고 | `진행을 통해`처럼 번역투일 수 있는 구절입니다. 문맥에 맞으면 그대로 둡니다. | `translationese-patterns`, `translationese-headings`, `translationese-exempt` |
| `literal-verb` | 경고 | `test를 더하다`처럼 영어 동사를 그대로 옮겼을 수 있는 동사입니다. `test를 추가하다`로 씁니다. | `literal-verbs`, `object-verbs` |
| `business-term` | 경고 | `배상할 돈`처럼 보고서와 검토 의견에 맞지 않는 일상어입니다. `손해배상금`으로 씁니다. | `business-terms` |
| `hanja-word` | 경고 | `익일`처럼 어려운 한자어나 한자 관형사입니다. `다음 날`로 씁니다. | `hanja-words` |
| `colloquial` | 경고 | `되게`, `근데`처럼 대화에서 쓰는 표현입니다. `매우`, `그런데`로 씁니다. | `colloquial-words` |
| `formal-word` | 경고 | `날수`처럼 문서에 더 알맞은 말이 있는 낱말입니다. `일수`로 씁니다. | `formal-words` |
| `native-verb` | 경고 | `오류가 나다`, `견주다`, `나쁘다`처럼 더 분명한 말로 수정할 동사와 형용사입니다. 건강이나 날씨를 말하는 `나쁘다`는 그대로 둡니다. | `native-verbs`, `native-verb-subjects` |
| `inline-formula` | 경고 | 문장 안에 쓴 계산식 가운데 답이나 금액이 든 식입니다. 결과만 씁니다. | `max-figures-per-sentence` |
| `figure-crowding` | 경고 | 수치가 네 개 이상 든 문장입니다. 날짜, 시각, 버전, 번호는 수치에서 제외합니다. | `max-figures-per-sentence` |
| `long-parenthesis` | 경고 | 안에 든 글이 공백을 빼고 40자를 넘는 괄호입니다. 괄호 안의 글은 별도의 문장으로 씁니다. | `max-parenthesis-chars` |
| `label-paragraph` | 경고 | `원인:` 같은 이름표 뒤에 두 문장 이상을 이어 쓴 문단입니다. 이름표를 삭제하고 문장으로 씁니다. | `max-label-sentences` |
| `adverb-after-reason` | 경고 | `~때문입니다`로 끝난 문장 바로 뒤에서 `그래서`로 시작한 문장입니다. 앞의 일이 뒤의 일의 원인이면 그대로 둡니다. | `reason-endings`, `result-adverbs` |
| `sentence-too-long` | 경고 | 110자가 넘는 산문 문장입니다. | `max-sentence-chars` |
| `comma-per-sentence` | 경고 | 나열이 아닌 쉼표가 세 개 이상 든 문장입니다. | `max-comma-per-sentence` |
| `comma-segment-length` | 경고 | 쉼표로 나눈 구간이 여덟 어절을 넘는 문장입니다. | `max-comma-segment-words` |
| `comma-after-conjunctive-adverb` | 경고 | `그러나,`처럼 접속 부사 바로 뒤에 찍은 쉼표입니다. | `conjunctive-adverbs` |
| `comma-after-connective` | 경고 | `확인했고,`처럼 연결 어미 뒤에 찍은 쉼표가 한도보다 많은 글입니다. | `connective-endings`, `max-connective-comma-per-1k` |
| `nominalization` | 경고 | `확인함`처럼 명사형으로 끝낸 산문 문장이 한도보다 많은 글입니다. | `nominalization-endings`, `max-nominalization-per-1k` |
| `demonstrative-density` | 경고 | `해당`, `이러한` 같은 지시어를 한도보다 자주 쓴 글입니다. | `demonstratives`, `max-demonstrative-per-1k` |
| `suffix-jeok-density` | 경고 | `~적`을 붙인 낱말을 한도보다 자주 쓴 글입니다. | `max-suffix-jeok-per-1k` |
| `particle-ui-density` | 경고 | 조사 `의`를 한도보다 자주 쓴 글입니다. | `max-particle-ui-per-1k` |
| `contrast-density` | 경고 | `A가 아니라 B` 같은 대조 구문을 한도보다 자주 쓴 글입니다. | `max-contrast-per-1k` |
| `redundant-plural` | 경고 | `여러 파일들`처럼 수량을 나타내는 말 뒤에 붙인 `들`입니다. `여러 파일`로 씁니다. | `plural-quantifiers` |
| `bold-density` | 경고 | 굵은 글씨가 네 개 이상 든 문단이나 항목입니다. | `max-bold-per-unit` |
| `repeated-gloss` | 경고 | 같은 영어 용어를 괄호로 두 번 이상 덧붙인 글입니다. | `max-repeated-english-gloss` |
| `bound-english` | 경고 | 조사가 붙은 영어 낱말이 한도보다 많은 문장입니다. 기본 한도가 0이므로 찾지 않습니다. | `max-bound-english-per-sentence` |
| `inclusive-term` | 경고 | `블랙리스트`처럼 차별로 읽힐 수 있는 용어입니다. `Blocklist`로 씁니다. | `inclusive-terms` |
| `hybrid-negation` | 경고 | `비blocking`처럼 한글 부정 접두사를 붙인 영어 낱말입니다. | `negation-prefixes` |
| `unexplained-term` | 오류 | 처음 나올 때 뜻을 설명하지 않은 용어입니다. 기본값에는 용어가 없으므로 찾지 않습니다. | `needs-gloss` |
| `flattery` | 답변에서만 오류 | `좋은 질문입니다`처럼 질문이나 지적을 칭찬하는 문장입니다. 삭제합니다. | `flattery-openers` |
| `filler` | 답변에서만 오류 | `도움이 되었기를 바랍니다` 같은 인사와 `기꺼이 도와드리겠습니다` 같은 머리말입니다. 삭제합니다. | `filler-phrases` |
| `offer` | 답변에서만 오류 | `원하시면 test도 작성해 드리겠습니다`처럼 마지막 문단에 쓴 묻지 않은 제안입니다. 삭제합니다. | `offer-conditions`, `offer-endings` |
| `korean-required` | 경고 | 한글 없이 40자 이상 쓴 답변입니다. | `korean-required-min-chars` |
| `self-reference` | `--bot`으로 검사할 때만 오류 | `제가 확인했습니다`처럼 bot이 자신을 가리킨 말입니다. 주어를 빼고 씁니다. | `bot-self-words`, `bot-self-possessive`, `bot-self-exempt` |

## 키 설명

찾을 말을 적는 키는 값을 비우거나 그 키로 시작하는 줄을 모두 삭제하면 검사하지 않습니다. `max-`로 시작하는 한도 키는 0을 적으면 검사하지 않습니다. 다르게 동작하는 키는 표에 적었습니다. 기본값은 [설정](#설정)의 블록에 있습니다.

| 키 | 뜻 |
| --- | --- |
| `advisory-rules` | 모든 글에서 경고로 보고할 규칙 이름입니다. |
| `chat-advisory-rules` | 답변과 도구에 넘기는 글에서만 경고로 보고할 규칙 이름입니다. 파일, commit 메시지, PR과 issue에서는 오류로 보고합니다. |
| `review-rules` | 파일을 편집할 때 새로 발생한 경고를 Claude에게 알릴 규칙 이름입니다. |
| `auto-replace-rules` | 파일을 포함한 모든 글에서 낱말을 자동으로 변경할 규칙 이름입니다. 적을 수 있는 이름은 [낱말 자동 치환](#낱말-자동-치환)에 있습니다. |
| `message-replace-rules` | 답변, commit 메시지, PR과 issue처럼 파일이 아닌 글에서만 낱말을 자동으로 변경할 규칙 이름입니다. |
| `wording-requests` | 사용자의 요청에 이 낱말이 있으면 글을 다듬어 달라는 요청으로 봅니다. 답변의 음차, 실무 표현, 콜론을 변경하지 않고 말투와 콜론도 검사하지 않습니다. |
| `general-reader-requests` | 사용자의 요청에 이 낱말이 있으면 일반 독자가 읽을 글을 써 달라는 요청으로 봅니다. 답변의 IT 용어, 보고서 용어, 콜론을 검사하지 않고 실무 표현도 변경하지 않습니다. |
| `register-requests` | 최근 요청 다섯 개 안에 이 낱말이 있으면 사용자가 말투를 정한 것으로 보고 답변의 말투를 검사하지 않습니다. 프로젝트의 말투와 같은 낱말은 무시합니다. |
| `answer-gate` | 답변을 표시하기 전에 확인하는 방식입니다. `rewrite`, `replace`, `off` 가운데 하나를 적으며 비우면 `rewrite`로 동작합니다. |
| `answer-rewrite-rules` | 경고만 있어도 답변의 문단을 수정하게 할 규칙 이름입니다. 오류가 있는 문단은 이 키와 관계없이 수정하게 합니다. |
| `answer-rewrite-max-hangul` | 한글이 이 글자 수를 넘는 문단은 수정하게 하지 않습니다. |
| `register` | 프로젝트의 말투입니다. `합니다체`, `해요체`, `혼용` 가운데 하나를 적습니다. |
| `banned-register-endings` | `register`로 정해지는 어미에 추가해 찾을 문장 끝의 어미입니다. 기본값에는 없는 키입니다. |
| `imperative-endings` | 답변에서 명령으로 볼 어미입니다. |
| `imperative-exempt` | `안녕하세요`처럼 말투와 명령 검사에서 통과시킬 말입니다. |
| `banned-address` | 답변에서 쓰지 않을 호칭입니다. 비우거나 삭제해도 `당신`은 찾습니다. |
| `banned-char` | 찾을 문자의 종류입니다. 비우거나 삭제해도 가운뎃점, 줄표, emoji, 한자, 가나는 찾습니다. |
| `allowed-emoji-shortcode` | 써도 되는 emoji shortcode의 이름입니다. `:tada:`를 쓰려면 `tada`를 적습니다. |
| `banned-attribution` | 찾을 생성 표시입니다. 값을 비우면 찾지 않고, 삭제하면 기본 목록을 찾습니다. |
| `quote-marker` | 인용 구간을 표시하는 주석의 이름입니다. 값을 비우면 인용 구간도 검사하고, 삭제하면 `korean-style-quote`를 사용합니다. |
| `banned-transliteration` | 영어로 쓸 음차입니다. `커밋=commit`처럼 적습니다. |
| `ambiguous-transliteration` | 일상에서도 쓰이므로 경고로만 보고할 음차입니다. `리뷰=review`처럼 적습니다. |
| `banned-translation` | 영어로 쓸 번역어입니다. `배포=deploy`처럼 적습니다. |
| `everyday-loanwords` | `로그인`처럼 개발 글이 아니어도 쓰는 음차입니다. 답변에 이런 음차만 있고 코드나 영어 개발 용어가 없으면 영어로 변경하지 않습니다. |
| `term-exempt` | IT 용어, 보고서 용어, 문어체 규칙에서 통과시킬 구절입니다. `카카오 로그인` 같은 제품 이름을 적습니다. |
| `general-reader-globs` | 일반 독자가 읽는 파일의 경로 pattern입니다. `notices/**`처럼 적습니다. |
| `lowercase-start-exempt` | 첫머리에서도 소문자로 쓸 이름입니다. 삭제하면 첫머리를 검사하지 않고, 값을 비우면 예외 없이 검사합니다. |
| `currency-symbols` | 통화 단위와 대신 쓸 기호입니다. `달러=$`처럼 적습니다. |
| `loanword-spelling` | 쓰지 않을 외래어 표기와 대신 쓸 표기입니다. `메세지=메시지`처럼 적습니다. |
| `required-spelling` | 팀이 쓰지 않는 표기와 대신 쓸 표기입니다. `홈페이지=웹사이트`처럼 적습니다. |
| `known-typos` | 오타와 맞는 철자입니다. `됬=됐`처럼 적습니다. |
| `inclusive-terms` | 차별로 읽힐 수 있는 용어와 대신 쓸 말입니다. |
| `negation-prefixes` | 영어 낱말에 붙이지 않을 한글 부정 접두사입니다. |
| `needs-gloss` | 처음 나올 때 뜻을 설명해야 하는 용어입니다. |
| `heading-form-endings` | 제목 끝에서 찾을 꼴입니다. `-하기`는 마지막 낱말이 `하기`로 끝나는 제목을, `-ㄴ 것`은 받침 `ㄴ` 뒤에 `것`이 오는 제목을 찾습니다. |
| `heading-form-exempt` | 제목 끝에 있어도 통과시킬 낱말입니다. 앞에 `_`를 붙이면 제목이 그 낱말 하나일 때만 통과합니다. |
| `colon-exempt` | 뒤에 값만 적으면 콜론을 붙여도 되는 이름표입니다. 삭제하면 콜론을 검사하지 않고, 값을 비우면 예외 없이 검사합니다. |
| `translationese-patterns` | 번역투 구절과 대신 쓸 표현입니다. 글 어디에서나 찾습니다. |
| `translationese-headings` | 제목이나 항목 이름이 그 낱말 하나일 때만 찾을 번역투입니다. |
| `translationese-exempt` | `법에 의해`처럼 번역투로 보지 않을 구절입니다. |
| `literal-verbs` | 영어 동사를 그대로 옮긴 말과 대신 쓸 표현입니다. |
| `literal-verb-exempt` | `literal-verbs`의 `@latin:` 항목에서 통과시킬 영어 목적어입니다. 예를 들어 `plan을 세우다`가 통과합니다. |
| `object-verbs` | 정해 둔 목적어와 함께 쓸 때만 찾을 동사입니다. |
| `object-verb-exempt` | `object-verbs`의 동사가 들어 있어도 통과시킬 구절입니다. |
| `double-passive` | 이중 피동이 되는 어간과 대신 쓸 어간입니다. `보여=보이`는 `보여지다`를 찾아 `보이다`로 안내합니다. |
| `calques` | 영어를 낱말 단위로 옮겨 만든 말과 대신 쓸 말입니다. 정상 쓰임이 없는 말만 적습니다. |
| `business-terms` | 보고서에 맞지 않는 일상어와 정식 용어입니다. `배상할 돈=손해배상금`처럼 적습니다. |
| `work-expressions` | 실무 표현으로 변경할 말입니다. `고치다=수정하다`처럼 기본형으로 적으면 활용형까지 변경합니다. |
| `work-expression-contexts` | 함께 쓴 말에 따라 다르게 변경할 말입니다. 형식은 [함께 쓴 말에 따른 치환](#함께-쓴-말에-따른-치환)에 있습니다. |
| `work-expression-exempt` | 실무 표현으로 변경하지 않을 구절이나 목적어입니다. `생각`을 적으면 `생각을 바꾸다`를 변경하지 않습니다. |
| `hanja-words`, `colloquial-words`, `formal-words` | 어려운 한자어, 구어, 문서에 맞지 않는 낱말과 대신 쓸 말입니다. `익일=다음 날`처럼 적습니다. |
| `native-verbs` | `native-verb`로 보고할 동사와 형용사의 활용형과 안내입니다. |
| `native-verb-subjects` | 뒤에 `나다`나 `생기다`를 쓰면 보고할 주어입니다. |
| `native-verb-noun-forms`, `native-verb-bound-nouns` | 명사와 글자가 같은 활용형(`날`)과, 뒤에 오면 그 활용형을 동사로 볼 말(`수`, `때`)입니다. |
| `reason-endings`, `result-adverbs` | 이유 문장의 끝말과 그다음 문장의 첫머리에서 찾을 접속 부사입니다. |
| `conjunctive-adverbs` | 뒤에 쉼표를 찍지 않을 접속 부사입니다. |
| `connective-endings`, `clause-min-words` | 절로 볼 연결 어미와 절의 최소 어절 수입니다. |
| `final-endings`, `sentence-min-hangul-ratio` | 산문 문장으로 볼 끝 글자와 한글의 최소 비율입니다. 두 조건에 맞는 문장에서만 쉼표와 길이를 검사합니다. |
| `max-sentence-chars` | 한 문장의 최대 글자 수입니다. |
| `max-comma-per-sentence` | 한 문장에 쓸 수 있는 쉼표의 개수입니다. 나열에 쓴 쉼표는 개수에서 제외합니다. |
| `max-comma-segment-words` | 쉼표 앞 구간의 최대 어절 수입니다. |
| `enumeration-word-max` | 나열 항목 하나로 볼 최대 어절 수입니다. |
| `max-connective-comma-per-1k` | 연결 어미 뒤에 찍는 쉼표의 한도입니다. 한글 1,000자당 횟수로 적습니다. |
| `nominalization-endings`, `demonstratives` | 빈도를 확인할 명사형 어미와 지시어입니다. |
| `max-nominalization-per-1k`, `max-demonstrative-per-1k`, `max-suffix-jeok-per-1k`, `max-particle-ui-per-1k` | 명사형 종결, 지시어, `~적`, 조사 `의`의 한도입니다. 한글 1,000자당 횟수로 적습니다. |
| `max-contrast-per-1k` | 대조 구문의 한도입니다. `ko=0.8`처럼 언어마다 적습니다. |
| `density-rule-floor` | 빈도를 확인하는 규칙에서 경고하기 시작할 최소 횟수입니다. |
| `density-margin` | 빈도가 한도를 얼마나 넘어야 경고할지 정하는 여유입니다. 표현이 나온 횟수가 적을수록 여유가 큽니다. |
| `plural-quantifiers` | 뒤의 명사에 `들`을 붙이지 않을 수량 표현입니다. |
| `max-bold-per-unit` | 문단이나 항목 하나에 쓸 수 있는 굵은 글씨의 개수입니다. |
| `max-repeated-english-gloss` | 같은 영어 용어를 괄호로 덧붙일 수 있는 횟수입니다. |
| `max-bound-english-per-sentence` | 한 문장에서 조사를 붙여 쓸 수 있는 영어 낱말의 개수입니다. |
| `max-figures-per-sentence` | 한 문장에 쓸 수 있는 수치의 개수입니다. 0을 적으면 계산식도 검사하지 않습니다. |
| `max-parenthesis-chars` | 괄호 하나에 쓸 수 있는 글자 수입니다. 공백은 글자 수에서 제외합니다. |
| `max-label-sentences` | 이름표 뒤에 이어 쓸 수 있는 문장의 개수입니다. |
| `flattery-openers` | 답변에서 찾을 칭찬입니다. |
| `filler-phrases` | 답변에서 찾을 인사와 머리말입니다. `도움이 되었기를 바`처럼 앞부분만 적으면 말투가 달라도 찾습니다. |
| `offer-conditions`, `offer-endings` | 제안으로 볼 조건 표현(`원하시면`)과 끝말(`드리겠`)입니다. 한 문장에 둘이 차례로 나올 때만 찾습니다. |
| `korean-required-min-chars` | 한글 없이 쓰면 경고할 답변의 최소 글자 수입니다. 0을 적으면 검사하지 않습니다. |
| `bot-self-words`, `bot-self-possessive`, `bot-self-exempt` | `--bot`으로 검사할 때 찾을 1인칭 낱말, 명사 앞에 쓰는 `제`, 통과시킬 구절입니다. |
| `writing-skill` | 한국어를 쓰기 전에 호출해야 하는 skill입니다. 값을 비우면 요구하지 않고, 삭제하면 `korean-rewrite`를 요구합니다. |
| `writing-skill-min-hangul` | 글에 한글이 이 글자 수 이상 있으면 skill을 요구합니다. |
| `writer-agent` | 한글이 많은 글을 맡길 agent입니다. 값을 비우면 요구하지 않고, 삭제하면 `korean-writer`를 요구합니다. |
| `writer-agent-min-hangul` | 파일, commit 메시지, PR과 issue에 한글을 이 글자 수 이상 쓰면 작성 agent를 요구합니다. 0을 적으면 요구하지 않습니다. |
| `writer-agent-answer-min-hangul` | 답변에 한글을 이 글자 수 이상 쓰면 작성 agent를 요구합니다. 0을 적으면 요구하지 않습니다. |
| `reviewer-model` | 글을 다시 읽을 검토 model입니다. 값을 비우면 검토하지 않고, 삭제하면 `sonnet`을 사용합니다. |
| `reviewer-min-hangul` | 요청에서 쓴 한글이 이 글자 수보다 적으면 검토하지 않습니다. |
| `reviewer-answer-min-hangul` | 답변의 한글이 이 글자 수보다 적으면 그 답변을 검토하지 않습니다. 0을 적으면 모든 답변을 제외합니다. |
| `reviewer-max-hangul` | 한 번에 검토할 한글의 최대 글자 수입니다. 이 수를 넘은 뒤의 글은 검토하지 않습니다. |
| `reviewer-timeout` | 검토 결과를 기다릴 시간입니다. 초 단위로 적습니다. |
| `doc-globs`, `source-globs` | 확장자와 관계없이 문서나 소스 파일로 검사할 경로 pattern입니다. |
| `skip-globs` | 검사하지 않을 파일의 경로 pattern입니다. `drafts/**`처럼 적습니다. |
| `sweep-skip-dirs` | `--all`로 검사할 때 제외할 directory 이름입니다. 비우거나 삭제하면 `.git`, `node_modules` 같은 기본 목록을 제외합니다. |
| `chat-tool-fields`, `agent-tool-fields` | 사용자나 agent가 읽는 글이 든 Claude Code 도구의 입력 필드입니다. `AskUserQuestion.question`처럼 적습니다. |

## 설정

검사기는 아래 `korean-style-rules` 블록만 읽습니다. 한 줄에 키 하나를 `키: 값` 형식으로 적으며, 빈 줄과 `#`으로 시작하는 줄은 읽지 않습니다. 값이 여러 개이면 쉼표로 나누므로 값 안에는 쉼표를 쓸 수 없습니다. 같은 키를 여러 줄에 적으면 값이 합쳐집니다. 값을 비울 때는 그 키로 시작하는 줄을 모두 삭제하고 `colon-exempt:`처럼 키만 적은 줄을 하나 남깁니다.

다음 표에서 낱말 표는 `banned-transliteration`, `ambiguous-transliteration`, `banned-translation`, `hanja-words`, `colloquial-words`, `formal-words`, `business-terms`를 말합니다.

| 표기 | 뜻 | 사용하는 키 |
| --- | --- | --- |
| `배포=deploy` | 앞의 말을 찾아 뒤의 말로 수정하게 합니다. | 대신 쓸 말을 적는 모든 키 |
| `훅\|후크=hook` | 여러 표기를 한 항목에 적습니다. | 낱말 표, `literal-verbs`, `object-verbs`, `native-verbs` |
| `풀 리퀘스트=pull request 또는 PR` | 대신 쓸 말이 여럿입니다. | 낱말 표, `translationese-patterns`, `translationese-headings`, `literal-verbs`, `object-verbs` |
| `갈래=뜻에 맞게 수정합니다.` | 마침표로 끝나는 문장을 적으면 그 문장을 안내로 보여 줍니다. | `translationese-patterns`, `literal-verbs`, `object-verbs`, `native-verbs` |
| `_타=다른` | 조사나 어미 없이 홀로 쓴 낱말만 찾습니다. | 낱말 표 |
| `^본=이` | 홀로 쓴 낱말 가운데 문장 첫머리에 있는 것만 찾습니다. | 낱말 표 |
| `-구요=-고요` | 앞말에 붙은 어미만 찾습니다. | 낱말 표 |
| `물어내-=배상하다` | 이 글자로 시작하는 말을 모두 찾습니다. | 낱말 표, `native-verbs`, `native-verb-bound-nouns`, `bot-self-words` |
| `@latin:세우=실행합니다` | 영어 낱말이 목적어일 때만 찾습니다. | `literal-verbs` |
| `@subject:생기-=발생하다` | `native-verb-subjects`의 낱말이 주어일 때만 찾습니다. | `native-verbs` |
| `skill\|agent>부르=호출합니다` | `>` 앞의 말이 목적어일 때만 찾습니다. | `object-verbs` |

```korean-style-rules
advisory-rules: translationese, literal-verb, comma-per-sentence, comma-segment-length, comma-after-conjunctive-adverb, comma-after-connective, sentence-too-long, nominalization, demonstrative-density, suffix-jeok-density, particle-ui-density, redundant-plural, bound-english, repeated-gloss, bold-density, contrast-density, inclusive-term, hybrid-negation, korean-required, ambiguous-transliteration, loose-translation, adverb-after-reason, hanja-word, colloquial, formal-word, native-verb, inline-formula, figure-crowding, long-parenthesis, label-paragraph, business-term
review-rules: translationese, literal-verb, redundant-plural, comma-after-conjunctive-adverb, hybrid-negation, inclusive-term, sentence-too-long, adverb-after-reason, hanja-word, colloquial, formal-word, native-verb, inline-formula, figure-crowding, long-parenthesis, label-paragraph, business-term
chat-advisory-rules: transliteration, lowercase-start, currency-notation, heading-form
auto-replace-rules: loanword-spelling, required-spelling, known-typo
message-replace-rules: transliteration, work-expression, colon
wording-requests: 다듬, 교정, 윤문, 번역, 맞춤법, 띄어쓰기, 표기, 퇴고, 첨삭, 문구, 오탈자, 자연스럽게 고쳐, 자연스럽게 수정, 매끄럽게 고쳐, 매끄럽게 수정, 어색한 표현, 어색한 문장, 어색한 글, 글을 고쳐, 글 고쳐, 문장을 고쳐, 문장 고쳐, 메일을 고쳐, 메일 고쳐
general-reader-requests: 공지, 안내문, 약관, 처리방침, 보도자료, 광고, 홍보, 뉴스레터, 도움말, 고객 안내, 고객에게 보낼, 이용자에게 보낼, 개발자가 아닌, 비개발, 전 직원, 임직원
register-requests: 합니다체, 해요체, 해라체, 반말, 평어, 존댓말, 구어체, 말투로, 말투는, 어투로, 친근하게
register: 합니다체
banned-address: 당신
imperative-endings: 하십시오, 하시오, 해라, 하라, 해줘, 해봐, 하세요, 하십쇼
imperative-exempt: 안녕하세요, 아니다, 감사합니다, 죄송합니다
flattery-openers: 좋은 질문입니다, 좋은 질문이네요, 좋은 질문이십니다, 좋은 지적입니다, 좋은 지적이네요, 좋은 지적이십니다, 훌륭한 질문입니다, 훌륭한 지적입니다, 정확한 지적입니다, 예리한 질문입니다, 아주 중요한 질문입니다
filler-phrases: 도움이 되었기를 바, 도움이 되셨기를 바, 도움이 됐기를 바, 도움이 되기를 바, 도움이 되길 바, 도움이 되었길 바, 도움이 되셨길 바, 도움이 됐길 바, 도움이 되었으면 좋겠, 도움이 되셨으면 좋겠, 도움이 됐으면 좋겠
filler-phrases: 언제든지 물어, 언제든 물어, 편하게 물어, 언제든지 질문해, 언제든 질문해, 편하게 질문해, 언제든지 말씀해, 언제든 말씀해, 편하게 말씀해, 기꺼이 도와
offer-conditions: 원하시면, 원하신다면, 원하실 경우, 원하시는 경우, 필요하시면, 필요하신 경우, 필요하다면, 필요하면, 괜찮으시다면, 괜찮다면, 주시면
offer-endings: 드리겠, 드릴게, 드릴께, 드릴 수 있, 드릴 수도 있, 드릴까
bot-self-words: 제가, 저는, 저도, 저를, 저만, 저의, 저에게, 저한테, 제게, 저로서는, 저희-
bot-self-possessive: 제
bot-self-exempt: 제 시간, 제 역할, 제 자리, 제 구실, 제 기능, 제 몫, 제 값, 제 위치, 제 모습, 제 갈 길, 제 맛, 제 철, 제 속도, 제 성능, 제 효과, 제 가치, 제 수명, 제 용량, 제 힘
korean-required-min-chars: 40
writing-skill: korean-rewrite
writing-skill-min-hangul: 20
writer-agent: korean-writer
writer-agent-min-hangul: 200
writer-agent-answer-min-hangul: 0
reviewer-model: sonnet
reviewer-min-hangul: 10
reviewer-answer-min-hangul: 30
reviewer-max-hangul: 6000
reviewer-timeout: 90
answer-gate: rewrite
answer-rewrite-rules: inline-formula, figure-crowding, long-parenthesis, label-paragraph, business-term, translationese, literal-verb, native-verb, formal-word, hanja-word, colloquial
answer-rewrite-max-hangul: 1500
banned-char: middot, em-dash, en-dash, emoji, hanja, kana, fullwidth-paren, broken-char
allowed-emoji-shortcode:
sentence-min-hangul-ratio: 0.3
final-endings: 다, 요, 까, 죠, 네, 오, 냐, 군
max-comma-per-sentence: 2
max-comma-segment-words: 8
enumeration-word-max: 8
conjunctive-adverbs: 그리고, 그러나, 그런데, 그러므로, 그래서, 따라서, 하지만, 또한, 즉, 결국, 반면, 오히려, 예를 들어, 특히, 게다가, 더구나, 한편
connective-endings: 고, 며, 으며, 이며, 지만, 면서, 아서, 어서, 해서, 라서, 이라서, 이라, 거나, 든지, 는데, 은데, 인데, 는데도, 므로, 니까, 으니, 면, 으면, 으나, 아, 어, 여, 해, 되, 아도, 어도, 라도, 도록, 려면, 려고, 기에, 길래, 다가, 더니, 자마자, 느라, 하여, 되어, 아니라, 때문에
max-connective-comma-per-1k: 6
clause-min-words: 2
double-passive: 보여=보이, 쓰여=쓰이, 잊혀=잊히, 읽혀=읽히, 잡혀=잡히, 찢겨=찢기, 닫혀=닫히, 열려=열리, 놓여=놓이, 모여=모이, 짜여=짜이, 나뉘어=나뉘, 불려=불리, 걸려=걸리, 들려=들리, 되어=되, 쌓여=쌓이, 팔려=팔리, 실려=실리, 뽑혀=뽑히, 깎여=깎이, 섞여=섞이, 담겨=담기, 바뀌어=바뀌
max-sentence-chars: 110
max-figures-per-sentence: 3
max-parenthesis-chars: 40
max-label-sentences: 1
nominalization-endings: 함, 됨, 임, 짐
max-nominalization-per-1k: 3
demonstratives: 해당, 상기, 이것, 그것, 이러한, 그러한, 이와 같은, 그와 같은
max-demonstrative-per-1k: 7
max-suffix-jeok-per-1k: 9
max-particle-ui-per-1k: 16
plural-quantifiers: 여러, 많은, 다양한, 모든, 수많은, 다수의
density-rule-floor: 4
density-margin: 2
translationese-patterns: 진행을 통해=~하여, 진행을 통하여=~하여, 수행을 통해=~하여, 수행을 통하여=~하여, 에 의하여=행위자를 붙인 피동문이면 행위자를 주어로 삼아 능동문으로 수정합니다. 근거를 뜻하는 말이면 그대로 둡니다., 에 의해=행위자를 붙인 피동문이면 행위자를 주어로 삼아 능동문으로 수정합니다. 근거를 뜻하는 말이면 그대로 둡니다.
translationese-patterns: 함에 있어=~할 때, 음에 있어=~할 때, 기간 동안=기간, 매주마다=매주, 매달마다=매달, 매년마다=매년, 매일마다=매일, 았었=았, 었었=었, 하지 않으면 안 된=해야 한, 하지 않으면 안 됩=해야 합, 것이 가능하=~할 수 있, 것이 가능합=~할 수 있습, 것이 가능했=~할 수 있었, 라고 생각된=라고 봅니, 라고 생각됩=라고 봅니, 에 위치하=에 있, 에 위치합=에 있습, 을 가지고 있=이 있, 를 가지고 있=가 있, 를 가능하게=~할 수 있게, 을 가능하게=~할 수 있게, 는 것을 허용=~할 수 있습니다, 는 것을 보장=반드시 ~합니다, 아무리 강조해도 지나치지 않=매우 중요합니다, 코드 밖에서=코드가 아닌 사용자가 직접, 어떤 모양으로=어떻게 또는 어떤 형식으로, 돌고 있=실행되고 있, 도는 중=실행 중, 돕니다=실행됩니다, 돌지 않=실행되지 않, 도는지=실행되는지, 돌았습=실행됐습, 시험용=test용, 시험 파일=test 파일, 시험 데이터=test data, 시험 data=test data, 승인을 묻=승인을 요청하, 승인을 물=승인을 요청하, 갈래=병렬로 나눈 작업을 가리키면 subagent나 worktree처럼 그 대상을 부르는 말로 수정합니다. 하나에서 갈라져 나간 부분이나 그 수를 뜻하면 그대로 둡니다.
translationese-exempt: 법에 의해, 법에 의하여, 법률에 의해, 법률에 의하여, 법령에 의해, 법령에 의하여, 규정에 의해, 규정에 의하여, 약관에 의해, 약관에 의하여, 계약에 의해, 계약에 의하여, 조약에 의해, 조약에 의하여, 협약에 의해, 협약에 의하여, 조례에 의해, 조례에 의하여, 판결에 의해, 판결에 의하여, 원칙에 의해, 원칙에 의하여, 정책에 의해, 정책에 의하여
translationese-exempt: 갈래로 나, 갈래로 갈, 갈래가 나뉘, 갈래가 나뉜, 갈래가 나뉠, 갈래가 나뉩, 갈래를 나누, 갈래를 나눠, 갈래를 나눈, 갈래를 나눌, 갈래를 나눕, 갈래를 나눴, 갈래갈래, 갈래길
translationese-headings: 왜=문제 및 원인 또는 배경
literal-verbs: @latin:세우|세워|세웁|세운|세울|세웠|세움=띄우거나 실행합니다, 서버를 세우|서버를 세웁|서버를 세워|서버를 세웠=server를 띄우거나 실행합니다, 환경을 세우|환경을 세웁|환경을 세웠=환경을 구성합니다, 시스템을 세우|시스템을 세웁|시스템을 세웠=시스템을 구축합니다, 빛을 발하=돋보입니다, 자리를 차지하=쓰입니다, 결정을 만드|결정을 만들|결정을 만듭|결정을 만들었=결정을 내립니다
literal-verbs: 센 값|센 횟수|센 개수|센 건수|센 결과=집계한 또는 계산한 또는 확인한
literal-verbs: @latin:더하고|더하면|더하는|더하려|더하지|더하여|더하자|더하겠|더해|더한|더할지|더할 수|더할 때|더할 예정|더할 계획|더할 거|더할 겁|더할까|더했|더합=추가합니다
literal-verbs: 미룹|미뤘|미루었|미루고|미루며|미루면|미루지|미루기|미루자|미루게|미루는|미루니|미루려|미루겠|미루던|미루도록|미룬|미룰|미뤄야|미뤄도|미뤄서|미뤄 두|미뤄 둡|미뤄 둔|미뤄 둘|미뤄 뒀|미뤄두|미뤄둡|미뤄둔|미뤄둘|미뤄뒀|미뤄 놓|미뤄 놨|미뤄놓|미뤄놨|미뤄 왔|미뤄 온|미뤄왔|미뤄온|미뤄 주|미뤄주|미뤄지|미뤄진|미뤄질|미뤄집|미뤄졌|미루어야|미루어도|미루어서|미루어 두|미루어 둡|미루어 둔|미루어 둘|미루어 뒀|미루어두|미루어 놓|미루어 왔|미루어 온|미루어 주|미루어지|미루어진|미루어질|미루어집|미루어졌=무엇을 나중으로 넘기는지 밝혀 `삭제를 보류합니다`나 `일정을 연기합니다`처럼 수정합니다.
object-verbs: 테스트|항목|줄|행|표|절|문단|문장|목록|기능|화면|버튼|메뉴|권한|조건|옵션|플래그|설정|단계|규칙|검사|안내|알림|문구|저장소|파일|함수|패키지|라이브러리|의존성|예시|경우|필드|키|표시|링크|탭|정보|이름|요청|개|가지|건|곳>더하고|더하면|더하는|더하려|더하지|더하여|더하자|더하겠|더해|더한|더할지|더할 수|더할 때|더할 예정|더할 계획|더할 거|더할 겁|더할까|더했|더합=추가합니다, 효과|성능|사용량|전송량|처리량|트래픽|비용|대역폭|규모|용량|부하|지표|영향>재지|재고 있|재려|잰|잴|잽니|쟀|재었|재야|재서|재면|재 보|재 봤|재 볼|재겠=측정합니다
object-verbs: 개수|수|횟수|건수|줄|글자|문자|낱말|어절|문장|문단|단어|항목|요청|응답|답변|오류|경고|위반|호출|실패|성공|파일|행|결과|빈도|token|사용자|방문자|접속|개|건|번>셉니다|셉니까|셌|세었|셀 수 있|셀 수도|셀 때|셀지|세어|세는|세려|세야|세겠|센다=집계합니다 또는 계산합니다 또는 확인합니다
object-verbs: skill|agent|subagent|model|tool|API|hook|webhook|script|module|method|function|constructor|handler|callback|endpoint|plugin|workflow|library|server|CLI|LLM|SDK|command|함수|메서드|생성자|도구|명령|명령어|프로그램|검사기|라이브러리|모듈|스크립트|스킬|에이전트|서브에이전트|모델|훅|서버|핸들러|콜백|엔드포인트|플러그인|워크플로|워크플로우>부르|부른|부를|부릅|부름|불러|불렀=실행한다는 뜻이면 `호출하다`로 수정합니다.
object-verb-exempt: 라고 부, 라고 불, 라고도 부, 라고도 불, 라 부, 라 불, 부르는 이름, 부를 이름, 부르는 말, 부르는 용어, 불러오, 불러와, 불러온, 불러올, 불러옵, 불러왔, 불러옴, 불러들, 불러일으
literal-verb-exempt: plan, roadmap, strategy, hypothesis, milestone, baseline, KPI, OKR
loanword-spelling: 워크플로우=워크플로, 레파지토리=레포지토리, 리포지터리=레포지토리, 디렉터리=디렉토리, 어플리케이션=애플리케이션, 아키텍쳐=아키텍처, 푸쉬=푸시, 라이센스=라이선스, 메세지=메시지, 맵핑=매핑, 컨텐츠=콘텐츠, 콘퍼런스=컨퍼런스, 콘셉트=컨셉, 콘트롤=컨트롤, 타깃=타겟, 섬네일=썸네일, 버젼=버전, 메뉴얼=매뉴얼, 프리젠테이션=프레젠테이션, 워크샵=워크숍, 업그래이드=업그레이드, 플래폼=플랫폼, 내비게이션=네비게이션, 스케쥴=스케줄, 캐쉬=캐시
inclusive-terms: whitelist=Allowlist, blacklist=Blocklist, 화이트리스트=Allowlist, 블랙리스트=Blocklist, slave=Secondary 또는 Follower
banned-transliteration: 커밋=commit, 머지=merge, 리베이스=rebase, 브랜치=branch, 푸시|푸쉬=push, 풀 리퀘스트|풀리퀘스트=pull request 또는 PR, 리포지토리|리포지터리|레포지토리|레포지터리|레파지토리|리파지토리=repository, 리포|레포=repo, 코드 리뷰=code review, 빌드=build, 컴파일=compile, 테스트=test
banned-transliteration: 픽스처=fixture, 모킹=mocking, 린트=lint, 린터=linter, 디버깅=debugging, 디버그=debug, 릴리스|릴리즈=release, 롤백=rollback, 롤아웃=rollout, 아티팩트=artifact, 파이프라인=pipeline, 워크플로|워크플로우=workflow
banned-transliteration: 캐시|캐쉬=cache, 캐싱=caching, 스크립트=script, 디렉터리|디렉토리=directory, 폴더=folder, 데이터베이스=database, 스키마=schema, 쿼리=query, 로그=log, 로깅=logging, 로그인=login
banned-transliteration: 로그아웃=logout, 서버=server, 브라우저=browser, 세션=session, 토큰=token, 옵션=option, 파라미터=parameter, 플래그=flag, 셸|쉘=shell, 모델=model, 프롬프트=prompt, 컨텍스트=context
banned-transliteration: 서브에이전트=subagent, 플러그인=plugin, 라이브러리=library, 모듈=module, 프레임워크=framework, 런타임=runtime, 인스턴스=instance, 리전=region, 프록시=proxy, 엔드포인트=endpoint, 핸들러=handler, 콜백=callback
banned-transliteration: 스케줄러=scheduler, 템플릿=template, 컴포넌트=component, 인터페이스=interface, 렌더링=rendering, 아키텍처|아키텍쳐=architecture, 프론트엔드|프런트엔드=frontend, 백엔드=backend, 마이그레이션=migration, 리팩터링|리팩토링=refactoring, 스토리지=storage, 스테이징=staging
banned-transliteration: 페이로드=payload, 메트릭=metric, 대시보드=dashboard, 모니터링=monitoring, 노드=node
banned-transliteration: 서버리스=serverless, 온디맨드=on-demand, 웹 서버|웹서버=web server, 로드 밸런서|로드밸런서=load balancer, 오토 스케일링|오토스케일링=autoscaling, 헬스 체크|헬스체크=health check, 커넥션 풀|커넥션풀=connection pool, 커넥션=connection, 트랜잭션=transaction, 미들웨어=middleware, 웹훅=webhook, 웹소켓=WebSocket
banned-transliteration: 쿠버네티스=Kubernetes, 도커=Docker, 디버거=debugger, 라우팅=routing, 라우터=router, 파싱=parsing, 파서=parser, 인코딩=encoding, 디코딩=decoding, 페이지네이션=pagination, 네임스페이스=namespace, 레플리카=replica, 샤딩=sharding, 레지스트리=registry, 리다이렉트=redirect, 임베딩=embedding
everyday-loanwords: 모델, 옵션, 로그인, 로그아웃, 브라우저, 폴더, 테스트, 템플릿, 세션, 스크립트, 릴리스, 릴리즈, 파이프라인, 모니터링, 대시보드, 캐시, 캐쉬, 빌드, 프레임워크, 워크플로, 워크플로우, 컨텍스트, 노드, 인터페이스, 푸시, 푸쉬, 라이브러리, 토큰, 플러그인, 로그, 온디맨드, 레지스트리
ambiguous-transliteration: 리뷰=review, 클론=clone, 포크=fork, 패치=patch, 태그=tag, 번들=bundle, 커버리지=coverage, 클라이언트=client, 레코드=record, 테이블=table, 알람=alarm, 백업=backup, 쿠키=cookie
ambiguous-transliteration: 콘솔=console, 터미널=terminal, 훅|후크=hook, 스킬=skill, 에이전트=agent, 패키지=package, 컨테이너=container, 클러스터=cluster, 네트워크=network, 포트=port, 도메인=domain, 시크릿=secret, 프로세스=process, 스레드=thread
ambiguous-transliteration: 이벤트=event, 큐=queue, 워커=worker, 트리거=trigger, 스텝=step, 리소스=resource, 타깃|타겟=target, 스냅샷=snapshot, 타임아웃=timeout, 프로덕션=production
banned-translation: 저장소=repository, 배포=deploy, 병합=merge, 분기=branch, 끌어오기 요청=pull request 또는 PR, 매개변수=parameter, 인자=argument, 의존성=dependency, 인증서=certificate
term-exempt: 푸시 알림, 카카오 로그인, 네이버 로그인, 구글 로그인, 애플 로그인, 분기별, 분기마다, 이번 분기, 지난 분기, 다음 분기, 플러그인 하이브리드, 되게 하, 되게 했, 되게 해, 되게 한, 되게 할, 되게 합, 되게 만, 본 적, 본 것, 본 바, 본 대로, 본 뒤, 본 다음, 본 후, 타 보니, 타 봤, 타 보면, 타 봐, 타 볼, 어깨를 견주, 어깨를 견줘, 어깨를 견준, 어깨를 견줄, 어깨를 견줍, 어깨를 견줬, 건강에 나, 건강이 나, 몸에 나, 기분이 나, 기분 나, 날씨가 나, 나쁜 짓
general-reader-globs:
lowercase-start-exempt: npm, npx, pnpm, nginx
colon-exempt: 제목, 수신, 발신, 참조, 받는 사람, 보내는 사람, 일시, 장소, 주소, 연락처, 전화, 전화번호, 이메일, 문의, 계좌
currency-symbols: 달러=$
heading-form-endings: -하기, -되기, -시키기, -보기, -쓰기, -묻기, -고르기, -맡기기, -바꾸기, -옮기기, -다듬기, -달기
heading-form-endings: -만들기, -고치기, -읽기, -찾기, -끄기, -켜기, -넣기, -지우기, -없애기, -줄이기, -늘리기, -좁히기, -다루기, -남기기, -합치기
heading-form-endings: -맞추기, -붙이기, -받기, -보내기, -가져오기, -불러오기, -배우기, -익히기, -비우기, -돌리기, -띄우기, -잡기, -풀기, -올리기
heading-form-endings: -는 법, -ㄴ 것, -ㄹ 것, -ㄹ 때, -ㄴ 일, -ㄹ 일
heading-form-exempt: 글쓰기, 띄어쓰기, 받아쓰기, 들여쓰기, 내어쓰기, 가로쓰기, 세로쓰기, 더하기, 빼기, 곱하기, 나누기, 끝말잇기, 보물찾기, 몸풀기, 본보기, 돋보기
heading-form-exempt: 즐겨찾기, 길찾기, 붙여넣기, 미리보기
heading-form-exempt: _보기, _읽기, _쓰기, _가져오기, _불러오기, _내려받기, _내보내기
hanja-words: 익일=다음 날, 금번=이번, 제고=높이다, 상이=다르다, 제반=모든, 소정=정해진, 의거=따라, 당해 연도=해당 연도, ^본=이, _타=다른, _동=같은
colloquial-words: -구요=-고요, -길래=-아서 또는 -므로, 되게=매우, 근데=그런데
formal-words: 날수=일수
native-verb-subjects: 비용, 요금, 과금, 금액, 오류, 에러, 장애, 문제, 지연, 사고, 충돌, 손실, 예외, 실패, 경고, 버그
native-verbs: @subject:나는-|나고|나고서|나며|나면|나면서|나서|나도|나도록|나지|나지만|나지요|나지는|나지도|나게-|나기-|나니-|나던-|나든-|나자|나자마자|나다|나므로|나요|나죠|나네|난|날|나곤|나다가|났-|납니-|난다-|나겠-|나려-|나더-|날지-|날까-=일어난다는 뜻이면 `발생하다`로 수정합니다.
native-verbs: @subject:생기-|생겨-|생긴-|생길-|생깁-|생겼-=일어난다는 뜻이면 `발생하다`로 수정합니다.
native-verbs: 견주고-|견주며-|견주면-|견주지-|견주기-|견주자-|견주니-|견주던-|견주도록|견주려-|견주어-|견주었-|견주겠-|견주다-|견주게-|견주곤|견주시-|견줘-|견준-|견줄-|견줍-|견줬-=`비교하다`로 수정합니다.
native-verbs: 나빠지-|나빠져-|나빠진-|나빠질-|나빠짐-|나빠집-|나빠졌-=무엇이 어떻게 달라졌는지 밝혀 씁니다. 품질이나 성능은 `저하되다`로 쓰고 상황이나 상태는 `악화되다`로 씁니다. 점수나 통과율은 `낮아지다`로 씁니다. 사람의 건강이나 날씨를 말하면 그대로 둡니다.
native-verbs: 나쁘-|나쁜-|나쁠-|나쁩-|나빠|나빠서-|나빠도-|나빠야-|나빠요-|나빴-=무엇이 어떤 상태인지 밝혀 `품질이 낮다`나 `잘못된 예`처럼 수정합니다. 해롭다는 뜻이거나 기분이나 날씨를 말하면 그대로 둡니다.
native-verb-noun-forms: 날
native-verb-bound-nouns: 수, 수가, 수도, 수는, 수만, 수밖에, 때, 때가, 때는, 때도, 때만, 때마다, 때까지, 때에, 때에는, 때에도, 때면, 것-, 거, 거라, 거라고, 거라는, 거라면, 거고, 거면, 거지만, 겁니다, 겁니까, 경우-, 가능성-, 뻔-, 만큼-, 듯-, 우려-, 위험-, 확률-, 염려-, 여지-, 리, 리가, 리는, 리도, 리라, 줄, 줄은, 줄을, 줄도, 줄로, 테고, 테니, 테니까, 테지만, 텐데, 법, 법한, 법도, 법합니다, 법하다
reason-endings: 때문입니다, 때문이다, 때문이에요, 때문이죠
result-adverbs: 그래서
required-spelling: 스크린숏=스크린샷
work-expressions: 그 밖에=그 외에, 그 밖의=그 외, 고치다=수정하다, 고쳐지다=수정되다, 바꾸다=변경하다, 바뀌다=변경되다, 지우다=삭제하다, 지워지다=삭제되다
work-expression-contexts: 토큰|token|인증서|certificate|키|key|시크릿|secret|기계|장비|부품|배터리|전구|디스크|disk|시계|프린터|복사기|에어컨|냉장고|세탁기|노트북|휴대폰|엘리베이터|보일러|배관>을 바꾸다=교체하다
work-expression-contexts: 토큰으로|token으로|인증서로|certificate로|키로|key로|시크릿으로|secret으로|장비로|부품으로>바꾸다=교체하다
work-expression-contexts: 토큰|token|인증서|certificate|키|key|시크릿|secret|장비|부품|배터리|디스크|disk>이 바뀌다=교체되다
work-expression-contexts: 로그인|login|계정|account|토큰|token|기능|API|라이브러리|library|패키지|package|데이터베이스|database|네트워크|network|VPN|프록시|proxy|포트|port|GPU|CPU|메모리|memory|디스크|disk|장비|요금제>을 쓰다=사용하다
work-expression-contexts: 모델을|model을|도구를|tool을|서버를|server를|서비스를|프로그램을|앱을|방식을>쓰다=사용하다
work-expression-contexts: #초|#분|#시간|#일|#영업일|#주|#주일|#개월|#달|#년|한 시간|두 시간|세 시간|한 달|두 달|세 달|한 주|일주일|이번 주|이번 달|하루|이틀|사흘|나흘|열흘|보름|며칠>안으로=내로
work-expression-contexts: #초|#분|#시간|#일|#영업일|#주|#주일|#개월|#달|#년|한 시간|두 시간|세 시간|한 달|두 달|세 달|한 주|일주일|이번 주|이번 달|하루|이틀|사흘|나흘|열흘|보름|며칠>안에=내에
work-expression-contexts: 만료가<#일|#시간|#주|#개월|#달|#년|#월|한 달|일주일|다가오|다가온|다가올|다가왔|다가와|도래|임박|가까|지나|지난|지날|지났|남|언제|오늘|내일=만료일이, 만료는<#일|#시간|#주|#개월|#달|#년|#월|한 달|일주일|언제|오늘|내일=만료일은
work-expression-contexts: 내로|내에|이내로|이내에>다가오다=도래하다, 만료|만료일|만기|만기일|기한|시한|납기|납기일|마감|마감일|기일>이 다가오다=임박하다
work-expression-contexts: 발생한 오류|새로 쓴 오류|있던 오류|찾은 오류|남은 오류>을 막다=차단하다, 오류만|에러만|error만>막다=차단하다
work-expression-contexts: 재발|사고|오류|에러|error|실수|장애|유출|누출|누락|손실|손상|피해|중복|충돌|회귀|낭비|혼동|혼란|오해|악용|남용|오용|변조|위조|훼손|감염|지연|실패|문제|이슈|issue|버그|bug|루프|loop|cold start|과금|과부하|침해|부작용|위험|리스크|파손|고장|화재|하락|저하|악화|확산|증가|감소|줄바꿈|줄 바꿈>을 막다=방지하다
work-expression-contexts: 발생하는 것|되는 것|생기는 것|실패하는 것|늘어나는 것|증가하는 것|는 일>을 막다=방지하다, 않도록>막다=하다, 입|귀|코|눈|숨|앞|구멍|틈|말문>을 막다=
work-expression-contexts: 요청|접속|접근|연결|호출|전송|통신|트래픽|traffic|로그인|login|commit|push|merge|deploy|저장>이 막히다=차단되다
work-expression-contexts: 기간|기한|일정>이 늘다|늘어나다=연장되다, 기간|기한|일정|응답 시간|처리 시간|실행 시간|대기 시간|소요 시간|작업 시간|복구 시간>이 줄다|줄어들다=단축되다
work-expression-contexts: 범위|대상|영역>이 늘다|늘어나다=확대되다, 범위|대상|영역>이 줄다|줄어들다=축소되다
work-expression-contexts: 이미지|image|화면|글자|고무줄|옷|소매|실력|솜씨|기량|주름|살>이 늘다|늘어나다=, 이미지|image|화면|글자|옷|소매|살>이 줄다|줄어들다=
work-expression-contexts: 막다=차단하다, 늘다|늘어나다=증가하다, 줄다|줄어들다=감소하다
work-expression-exempt: 고쳐 읽, 고쳐 적, 바꿔 넣, 바꿔 적, 고쳐 쓰, 고쳐 쓴, 고쳐 쓸, 고쳐 써, 고쳐 썼, 고쳐 씁, 고쳐 앉, 새로 고, 바꿔 말, 바꿔서 말, 바꾸어 말, 바꿔 쓰, 바꿔 쓴, 바꿔 쓸, 바꿔 써, 바꿔 썼, 바꿔 씁, 바꾸어 쓰, 바꾸어 쓸, 바꿔 생각, 바꿔 놓, 바꿔 끼, 바꿔 입, 바꿔 타, 바꿔 탄, 바꿔 탔, 줄 바, 줄을 바, 줄이 바, 서로 바, 화면 지, 화면을 지, 에 지, 에게 지, ^지우는, 막다른, 막나가, 막되먹, 막돼먹, 막을 내, 막을 올, 막을 열, 막을 걷, 늘어놓, 늘어놨, 늘어서 있, 줄어든 말, 줄어든 꼴, 줄어든 형태, 줄어든 표현, 줄어든 모음
business-terms: 배상할 돈|물어줄 돈=손해배상금, 물어낼 돈=손해배상금 또는 위약금, 낼 돈|내야 할 돈=납부할 금액 또는 미지급금, 받을 돈=미수금 또는 수령할 금액, 못 받은 돈=미수금, 외상값=미수금 또는 외상매출금 또는 외상매입금, 남은 돈=잔액, 빌린 돈=차입금, 맡긴 돈=예치금 또는 보증금, 돌려받을 돈=환급금 또는 반환받을 금액, 돈이|돈을|돈은|돈도|돈만|돈으로=금액 또는 비용 또는 자금
business-terms: 물어주고-|물어주며-|물어주면-|물어주지-|물어주기-|물어주는-|물어주어-|물어주었-|물어줘-|물어준-|물어줄-|물어줬-|물어줍-|물어내-|물어낸-|물어낼-|물어냈-|물어냅-=배상하다 또는 지급하다, 맡긴 업무=위탁한 업무 또는 배정한 업무, 맡긴 정보|맡긴 개인정보=위탁한 개인정보, 맡긴 데이터=위탁한 데이터, 맡긴 회사=위탁사 또는 수탁사, 맡은 회사|맡은 업체=수탁사 또는 담당 업체, 사람을 뽑-|직원을 뽑-|인원을 뽑-=채용하다 또는 선정하다
work-expression-exempt: 병, 질병, 고장, 버릇, 습관, 자세, 태도, 성격, 체질, 표정, 목소리, 모습, 생각, 마음, 기분, 관점, 인식, 분위기, 상황, 세상, 인생, 삶, 사람, 말, 입장, 날씨, 계절, 시대, 날짜, 연도, 학기, 학년, 해, 달, 날, 밤낮, 신호, 신호등, 자리, 옷, 신발
work-expression-exempt: 책임, 부담, 의무, 짐, 기억, 의심, 느낌, 인상, 흔적, 낙서, 글씨, 화장, 얼룩, 어깨, 뜻, 의미, 어감, 시제, 맥락
work-expression-exempt: 기계, 장비, 부품, 배터리, 전구, 시계, 프린터, 복사기, 에어컨, 냉장고, 세탁기, 노트북, 휴대폰, 엘리베이터, 보일러, 배관, 지붕, 건물, 집, 차, 자동차
known-typos: 됬=됐, 어떻해=어떡해, 할께=할게, 갈께=갈게, 있읍니다=있습니다, 없슴=없음, 알겠슴=알겠음, 바꼈=바뀌었, 바뀜었=바뀌었
calques: 비멱등=멱등하지 않은, 미추적=추적하지 않는, 반랙=half-rack, 전랙=full-rack, 응답 모양=응답 형식, 바깥 접속=외부 접속, 묶음 commit=여러 변경을 합친 commit
needs-gloss:
negation-prefixes: 비, 논, 무, 미, 반
max-bound-english-per-sentence: 0
max-repeated-english-gloss: 1
max-bold-per-unit: 3
max-contrast-per-1k: ko=0.8, en=0.5
chat-tool-fields: AskUserQuestion.question, AskUserQuestion.header, AskUserQuestion.label, AskUserQuestion.description, SendUserFile.caption, ExitPlanMode.plan
agent-tool-fields: Task.prompt, Task.description, Agent.prompt, Agent.description
doc-globs:
source-globs:
skip-globs: node_modules/**, dist/**, build/**, coverage/**, vendor/**, .venv/**, **/*.min.js, **/*.generated.*, skill/korean-style/register/*.md, **/_workspace/**
sweep-skip-dirs: .git, node_modules, dist, build, coverage, vendor, .venv, __pycache__, target
quote-marker: korean-style-quote
banned-attribution: Generated with [Claude Code], Generated with Claude Code, noreply@anthropic.com
```
