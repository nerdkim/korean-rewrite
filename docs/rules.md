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

오류는 프로젝트가 정한 표기나 말투에 맞지 않는 표현입니다. 오류가 있으면 파일 쓰기와 commit이 차단되므로 수정해야 합니다. 경고는 정상 문장에도 나올 수 있는 표현이므로 작업을 차단하지 않습니다. 경고로 알린 표현이라도 문맥에 맞으면 수정하지 않습니다. 경고를 없애려고 자연스러운 표현을 변경하거나 한 뜻의 문장을 나누지도 않습니다.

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

### 과거형

답변, commit 메시지, PR과 issue에 올리는 글, 질문, 파일 설명에 쓴 합니다체 문장에서는 `했`을 `하였`으로, `됐`을 `되었`으로 자동 변경합니다. 예를 들어 `문구를 수정했고 가격은 유지했습니다`는 `문구를 수정하였고 가격은 유지하였습니다`가 됩니다. 규칙 이름은 `past-tense`입니다. 이 규칙은 찾은 말을 변경하기만 하고 오류나 경고로 보고하지 않습니다.

다음은 변경하지 않습니다.

- 파일에 쓴 과거형
- 해요체와 해라체 문장, `확인했음`처럼 명사형으로 끝낸 메모
- 따옴표나 코드 안의 글
- `했었습니다`처럼 과거형 어미를 두 번 붙인 꼴

다만, 언어 이름이 없거나 `text`, `markdown`으로 표시한 코드 블록에 담은 한국어 글에서는 변경합니다. 글을 다듬어 달라는 요청에 답할 때 변경하는 문장은 [낱말 자동 치환](#낱말-자동-치환)에 있습니다.

변경할 말을 조정하려면 `past-tense-forms`에 찾을 글자와 대신 쓸 글자를 `했=하였`처럼 적습니다. `감사했=`처럼 `=` 뒤를 비우면 그 말은 변경하지 않습니다. 기본값에서는 `감사했습니다`, `죄송했습니다`, `확인해야 했습니다`처럼 줄이지 않으면 어색한 말을 제외했습니다. `봤습니다` 같은 다른 준말도 변경하지 않습니다. 이런 말까지 변경하려면 `봤=보았`처럼 추가합니다.

이 규칙을 사용하지 않으려면 `message-replace-rules`에서 `past-tense`를 삭제합니다. 그러면 `고쳤습니다`를 자동 변경할 때도 `수정했습니다`로 씁니다. 다만, skill과 output style에도 `수정하였습니다`처럼 쓰라는 지시가 있습니다. 따라서 줄인 꼴로 쓰게 하려면 프로젝트의 `CLAUDE.md`에 `수정했습니다`로 쓰라고 적고, 작성 agent에게 넘기는 메모에도 같은 지시를 적으라는 내용을 추가해야 합니다.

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

- `translationese`는 `진행을 통해`, `것이 가능합니다`, `사용자에 의해`, `검토가 이루어졌습니다`, `효과적이라고 할 수 있습니다` 같은 구절과 `왜` 하나만 적은 제목을 경고로 보고합니다. `요청에 대한 응답`, `VPN을 통해 접속합니다`, `법에 의해`, `합의가 이루어졌습니다` 같은 정상 용법은 통과합니다. `허가 여부를 답해 주십시오`, `승인 여부를 답해 주십시오`처럼 허가나 승인을 요청하면서 여부만 묻는 문장도 이 규칙으로 보고합니다. 이런 문장은 번역투가 아니지만 무엇을 요청하는지 드러나지 않으므로 함께 찾습니다. `계정 발급을 허가해 주십시오`처럼 직접 요청하는 문장으로 수정합니다. `승인 여부를 알려 주십시오`는 진행 상황을 묻는 문장일 수 있고 `허가 여부를 회신해 주십시오`는 공문에 쓰는 표현이므로 보고하지 않습니다.
- `literal-verb`는 영어 동사나 표현을 그대로 옮긴 말을 경고로 보고합니다. `test를 더했습니다`는 `test를 추가했습니다`로, `skill을 부릅니다`는 `skill을 호출합니다`로 수정합니다. `성공적으로 완료했습니다`는 `완료했습니다`로, `강력한 이해`는 `충분한 이해`로, `개선을 수행합니다`는 `개선합니다`로 수정합니다. `변화를 가져옵니다`는 무엇이 어떻게 달라지는지 씁니다. `담당자를 불렀습니다`처럼 목적어가 다르면 통과합니다.
- `calque`는 `비멱등`, `응답 모양`처럼 영어를 낱말 단위로 옮겨 만든 말을 오류로 보고합니다. `멱등하지 않은`, `응답 형식`으로 수정합니다.
- `double-passive`는 `보여집니다` 같은 이중 피동을 오류로 보고합니다. `보입니다`로 수정합니다.

## 상황에 맞는 용어와 실무 표현

`business-term`은 보고서와 계약 검토 의견에 맞지 않는 일상어를 경고로 보고합니다. `배상할 돈`은 `손해배상금`으로 수정합니다. 문맥에 따라 정확한 용어가 다르므로 자동으로 변경하지 않고 후보만 보여 줍니다.

`고치다`, `바꾸다`, `막다` 같은 동사는 보고하지 않고 `수정하다`, `변경하다`, `차단하다`처럼 회사에서 쓰는 표현으로 자동 변경합니다. 파일에 쓴 동사는 변경하지 않습니다. 대신 쓸 말이 하나인 동사는 `work-expressions`에, 함께 쓴 말에 따라 달라지는 동사는 `work-expression-contexts`에 적습니다. 변경된 말이 문장에 어울리지 않으면 그 구절이나 목적어를 `work-expression-exempt`에 추가합니다.

동사를 기본형으로 적으면 활용형까지 변경합니다. `그대로 두다=유지하다`처럼 동사 앞에 다른 말을 붙인 표현도 적을 수 있습니다. 대신 쓸 말은 `하다`, `되다`, `지다`로 끝나야 합니다. 과거형과 `-서`로 이어지는 활용형은 줄이지 않은 꼴로 변경합니다. 예를 들어 `고쳤습니다`는 `수정하였습니다`로, `고쳐서`는 `수정하여`로 변경합니다. 다만, `past-tense` 규칙을 사용하지 않으면 과거형을 `수정했습니다`로 씁니다. 대신 쓸 말이 `지다`로 끝나거나 문장이 해요체일 때도 `불명확해졌습니다`, `수정했어요`처럼 줄인 꼴로 변경합니다. 대신 쓸 말이 형용사이면 `흐리다=불명확하다(형용사)`처럼 뒤에 `(형용사)`를 붙입니다. 그러면 `흐리는`이 `불명확하는`이 아니라 `불명확한`으로 변경됩니다.

### 함께 쓴 말에 따른 치환

`work-expression-contexts`에는 다음 형식으로 적습니다. 함께 쓴 말이 여러 개이면 `|`로 나눕니다. 숫자가 올 자리에는 `#`을, 영어 낱말이 올 자리에는 `@latin`을 적습니다. `을`로 적으면 `를`도, `이`로 적으면 `가`도 찾습니다.

| 형식 | 적용 조건 | 예 |
| --- | --- | --- |
| `앞말>을 동사=대신 쓸 말` | 앞말이 동사의 목적어입니다. | `token>을 바꾸다=교체하다` |
| `앞말>이 동사=대신 쓸 말` | 앞말이 동사의 주어입니다. | `기간>이 늘다=연장되다` |
| `꾸미는 말 *>을 동사=` | `깨진`처럼 꾸미는 말이 붙은 명사가 동사의 목적어입니다. | `깨진 *>을 그대로 두다=` |
| `*>을 동사=` | 먼저 적은 항목에 없는 말이 동사의 목적어입니다. 이런 목적어와 함께 쓴 동사를 변경하지 않을 때 적습니다. | `*>을 지켜보다=` |
| `앞말>표현=대신 쓸 말` | 앞말이 표현 바로 앞에 있습니다. | `#일>안으로=내로` |
| `-끝 글자>표현=대신 쓸 말` | 표현 바로 앞의 어절이 이 글자로 끝납니다. | `-는지>지켜보다=확인하다` |
| `^>표현=대신 쓸 말` | 표현이 문장, 제목, 목록 항목, 표 칸의 첫머리에 있거나 쉼표, 콜론, 여는 괄호 바로 뒤에 있습니다. | `^>그대로 두다=유지하다` |
| `@latin>을 동사=대신 쓸 말` | 영어 낱말, 코드, 인용한 말이 동사의 목적어입니다. | `@latin>을 지켜보다=모니터링하다` |
| `표현<뒷말=대신 쓸 말` | 뒷말이 표현 바로 뒤에 있습니다. 동사에는 사용할 수 없습니다. | `만료가<#일=만료일이` |
| `표현=대신 쓸 말` | 위 조건에 맞는 항목이 없습니다. | `막다=차단하다` |

여러 항목에 맞으면 먼저 적은 항목을 적용합니다. `오류>을 그대로 두다=`처럼 `=` 뒤를 비우면 변경하지 않습니다. 목적어를 적고 `=` 뒤를 비운 항목은 `오류는 작업 범위가 아니어서 그대로 두었습니다`처럼 목적어와 동사 사이에 다른 절이 있는 문장과 목적어를 앞 문장에만 적은 문장에도 적용합니다. 다만, `*>을 동사=`로 적은 항목은 이런 문장에 적용하지 않습니다. `깨진 *`처럼 적으면 `깨진 link`와 `깨진 내부 link 2개`를 모두 찾습니다. `-인지>이 흐리다=불명확하다(형용사)`처럼 주어 자리에 `-`로 시작하는 말을 적으면 `누구인지 흐려서`처럼 조사가 없는 주어도 찾습니다. `@latin 결과`처럼 `@latin` 뒤에 말을 붙이면 `check 결과를 지켜봅니다`도 찾습니다.

어간이 한 글자인 동사를 조건 없이 적으면 다른 낱말까지 변경될 수 있습니다. 예를 들어 `사다=구매하다`만 적으면 `삼 일 뒤`가 `구매 일 뒤`로 변경됩니다. 이런 동사는 `노트북>을 사다=구매하다`처럼 앞말 조건을 붙여 적습니다. `돕다`, `짓다`, `묻다`처럼 불규칙하게 활용하는 동사는 일부 활용형을 찾지 못합니다.

## 격식 있는 문어체

다음 네 규칙은 맞춤법이 아니라 문체를 확인하므로 경고로 보고합니다.

- `hanja-word`는 `익일`, `금번`, `본 문서` 같은 관공서 문투를 찾습니다. `다음 날`, `이번`, `이 문서`로 수정합니다.
- `colloquial`은 `되게`, `근데`, `확인했구요` 같은 구어를 찾습니다. `매우`, `그런데`, `확인했고요`로 수정합니다.
- `formal-word`는 문서에 더 알맞은 말이 있는 낱말을 찾습니다. `날수`는 `일수`로, `까닭`은 `이유`로, `잣대`는 `기준`으로, `되풀이`는 `반복`으로 수정합니다. `이중 잣대`는 통과합니다. 나머지 낱말은 규칙 블록의 `formal-words`에 있습니다.
- `native-verb`는 더 분명한 말로 쓸 수 있는 동사와 형용사를 찾습니다. `오류가 났습니다`는 `오류가 발생했습니다`로, `두 값을 견주었습니다`는 `두 값을 비교했습니다`로 수정합니다. `설정 파일을 들여다보았습니다`는 `설정 파일을 확인했습니다`로, `문구를 손보았습니다`는 `문구를 수정했습니다`로 수정합니다. `성능이 나빠졌습니다`는 `성능이 저하됐습니다`처럼 무엇이 어떻게 달라졌는지 밝혀 씁니다.

`차이가 났습니다`, `앞에서 본 문서`, `건강에 나쁩니다`, `지붕을 손보았습니다`처럼 뜻이 다른 표현은 통과합니다. 잘못 찾은 구절은 `term-exempt`에 추가합니다.

## 비유 표현과 상투적인 표현

- `figurative`는 업무 글에 맞지 않는 비유 표현을 찾습니다. `이번 제휴는 해외 진출의 마중물이 됩니다`는 `이번 제휴로 해외 판매를 시작할 수 있습니다`처럼 실제로 일어나는 일로 수정합니다. `새 요금제가 시장의 지형을 바꿉니다`도 찾습니다.
- `cliche`는 새 정보 없이 습관처럼 쓰는 표현과 문장 틀을 찾습니다. `이번 조사 결과는 시사하는 바가 큽니다`는 무엇을 알 수 있는지 쓰고, 쓸 내용이 없으면 삭제합니다. `핵심은 재고를 줄이는 것입니다`는 `재고를 줄여야 합니다`로 수정합니다. `핵심 고객은 3곳입니다`처럼 대상을 가리키는 말은 통과합니다.

두 규칙은 모두 경고입니다. 검사기는 글자만 비교하므로 `무거운 배낭이 어깨를 짓누릅니다`처럼 글자 그대로의 뜻으로 쓴 말도 찾기 때문입니다. 이런 말과 문학적인 글은 수정하지 않습니다. 따옴표로 인용한 글과 코드 블록에서는 찾지 않습니다.

답변에서는 이 경고만 있어도 Claude에게 그 문단을 수정하게 합니다. 수정하게 하지 않으려면 `answer-rewrite-rules`에서 두 규칙의 이름을 삭제합니다.

잘못 찾은 구절은 `term-exempt`에 추가합니다. 찾을 표현은 `figurative-words`나 `cliches`에 추가합니다. 적는 형식은 [설정](#설정)에 있습니다.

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
- `repeated-phrase`는 문단, 목록 항목, 표의 행 하나에서 같은 표현을 `max-repeats-per-unit`에 적은 횟수보다 많이 쓴 곳을 찾습니다. 기본값에서 `결국`과 `이를 통해`는 한 번, `다양한`은 두 번까지 쓸 수 있습니다. `또한`, `아울러`, `나아가`처럼 뜻이 비슷한 말은 횟수를 합산합니다. 제목과 따옴표 안에 쓴 표현, `term-exempt`에 적은 구절에 든 표현은 횟수에서 제외합니다. 뜻이 겹치는 문장은 합치고, 삭제해도 뜻이 같은 표현은 삭제합니다.

## 답변의 인사와 제안

답변에 습관처럼 붙이는 칭찬, 인사, 제안을 오류로 보고합니다. 상대가 알아야 할 내용이 아니므로 삭제합니다.

- `flattery`는 `좋은 질문입니다`, `예리한 지적입니다`, `핵심을 찌르는 질문입니다`처럼 질문이나 지적을 칭찬하는 문장을 찾습니다. `상위 1% 사용자입니다`처럼 사용자를 추켜세우는 문장과 `감정은 정당합니다`처럼 사용자의 감정에 동조하는 문장도 찾습니다.
- `filler`는 `도움이 되었기를 바랍니다` 같은 인사와 `기꺼이 도와드리겠습니다` 같은 머리말을 찾습니다.
- `offer`는 마지막 문단에서 `원하시면 test도 작성해 드리겠습니다`처럼 조건을 붙인 제안을 찾습니다. 조건 없이 묻는 `지금 deploy해 드릴까요?`와 사용자가 할 일을 알리는 `필요하면 다시 실행해 주십시오`는 통과합니다.

`filler`와 `offer`는 코드 블록, 따옴표로 인용한 글, 도구에 넘기는 글에는 적용하지 않습니다.

## Bot이 자신을 부르는 1인칭 표현

Bot이 사용자에게 보내는 메시지에 `제가 확인했습니다`처럼 bot 자신을 가리키는 말이 있으면 `self-reference` 오류입니다. 주어를 빼고 할 일과 결과만 씁니다. `문제가`, `제1조`, `제 역할`처럼 자신을 가리키지 않는 말은 통과합니다.

Claude Code hook은 이 규칙을 적용하지 않습니다. 검사 명령에 `--bot`을 붙이거나 코드에서 `checkText(글, 규칙, 'chat', { bot: true })`로 호출할 때만 적용합니다. `--bot`은 `--text`, `--stdin`, `--file`과 함께 사용합니다.

## 낱말 자동 치환

대신 쓸 말이 하나로 정해진 낱말은 오류로 보고하지 않고 코드가 변경합니다. 조사도 받침에 맞춰 변경하므로 `콘셉트를`은 `컨셉을`이 됩니다. 검사 명령은 `--fix`를 붙였을 때만 변경합니다.

- `auto-replace-rules`에 적은 규칙은 파일을 포함한 모든 글에서 낱말을 변경합니다. 기본값은 `loanword-spelling`, `required-spelling`, `known-typo`입니다.
- `message-replace-rules`에 적은 규칙은 답변, commit 메시지, PR과 issue, 질문, 파일 설명에서 낱말을 변경하고 파일에서는 변경하지 않습니다. 기본값은 `transliteration`, `work-expression`, `past-tense`, `colon`입니다.

두 키에는 이 일곱 이름만 적을 수 있습니다. 글마다 변경하지 않는 부분은 다음과 같습니다.

| 글 | 변경하지 않는 부분 |
| --- | --- |
| 모든 글 | 코드, 인용한 글, URL, 이메일 주소, 파일 이름, `주식회사`나 `(주)`가 붙은 회사 이름 |
| 파일 | 이번 편집 전부터 있던 줄 |
| 답변 | 사용자가 요청에 쓴 표기, 개발 용어가 없는 답변에 쓴 `로그인` 같은 음차 |
| 계획, agent에게 주는 prompt | 글 전체 |
| Auto mode의 질문과 파일 설명 | 글 전체 |

언어 이름이 없거나 `text`, `markdown`으로 표시한 코드 블록에 한국어 글을 담으면 사용자가 복사해 쓸 글로 보고 변경합니다.

글을 다듬어 달라는 요청(`wording-requests`)이나 일반 독자가 읽을 글을 써 달라는 요청(`general-reader-requests`)에 답할 때는 음차와 콜론을 변경하지 않습니다. 사용자가 부탁한 글의 표현은 변경하면 안 됩니다. 그래서 실무 표현은 Claude가 작업 결과를 보고한 문장에서만 변경합니다. 작업 결과를 보고한 문장인지는 다음 두 가지로 판단합니다.

- 변경할 말이 든 문장에서 그 말보다 앞에 따옴표나 백틱으로 인용한 표현이 있고 그 표현 바로 뒤에 조사가 붙어 있으면 작업 보고로 봅니다. `'지난달'을 '11월'로 고쳤습니다`가 그런 문장입니다. 과거형 `했`과 `됐`은 이런 문장에서만 변경합니다.
- 글을 다듬어 달라는 요청에서는 `고쳤습니다`나 `고치겠습니다`처럼 한 일이나 할 일을 알리며 끝낸 문장도 작업 보고로 봅니다. 다만, 요청에 `공지`처럼 일반 독자가 읽을 글을 뜻하는 낱말이 함께 있으면 인용한 표현이 있는 문장만 작업 보고로 봅니다.

이런 요청에 답할 때 코드 블록과 인용 블록에 든 글에서는 실무 표현과 과거형을 변경하지 않습니다. 사용자가 요청에 쓴 말도 변경하지 않습니다. 다만, `메세지` 같은 외래어 표기와 `스크린숏` 같은 프로젝트 표기는 코드 블록과 인용 블록에서도 변경합니다.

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

기본값은 `sonnet`입니다. `opus`는 번역투를 더 많이 찾지만 비용이 `sonnet`의 약 2.8배입니다. `haiku`는 비용이 가장 낮지만 자연스러운 문장을 잘못 지적한 횟수가 가장 많습니다.

2026년 12월 28일에 Claude Code 2.1.354로 측정했습니다. 예문 44개를 묶음 6개로 나눠 model마다 여섯 번씩 보냈고, 표의 횟수는 여섯 번의 결과를 합산한 값입니다. 예문 가운데 25개는 자연스러운 문장입니다. 나머지에는 번역투, 보고서의 일상어, 필요 없는 내용, 업무 글에 맞지 않는 표현(`그대로 두다`, `허가 여부를 답해 주십시오` 등) 가운데 하나가 들어 있습니다. 예문과 판단 기준은 이 도구 repository의 `test/fixtures/eval/reviewer.json`에 있습니다.

| 항목 | Sonnet | Opus | Haiku |
| --- | --- | --- | --- |
| 번역투 지적 | 48번 중 37번 | 48번 중 48번 | 48번 중 31번 |
| 보고서의 일상어 지적 | 24번 중 24번 | 24번 중 24번 | 24번 중 24번 |
| 필요 없는 내용 지적 | 12번 중 12번 | 12번 중 12번 | 12번 중 9번 |
| 업무 글에 맞지 않는 표현 지적 | 30번 중 30번 | 30번 중 30번 | 30번 중 29번 |
| 자연스러운 문장에 대한 잘못된 지적 | 150번 중 1번 | 150번 중 3번 | 150번 중 15번 |
| 묶음 하나의 평균 비용 | $0.0085 | $0.0234 | $0.0016 |
| 응답 시간 중앙값 | 5.1초 | 6.8초 | 12.5초 |

검토 지시에는 예문에 나오는 `이외`와 `이슈가 존재합니다`를 지적하지 말라는 내용이 있습니다. 예문에 나오는 `그대로 두다`와 허가 여부를 묻는 문장을 지적하라는 내용도 있습니다. 따라서 처음 보는 글에서는 결과가 다를 수 있습니다.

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
| `translationese` | 경고 | `진행을 통해`처럼 번역투일 수 있는 구절과 `허가 여부를 답해 주십시오`처럼 여부만 답해 달라는 문장입니다. 문맥에 맞으면 수정하지 않습니다. | `translationese-patterns`, `translationese-headings`, `translationese-exempt` |
| `literal-verb` | 경고 | `test를 더하다`, `성공적으로 완료하다`처럼 영어 동사나 표현을 그대로 옮겼을 수 있는 말입니다. 각각 `test를 추가하다`, `완료하다`로 씁니다. | `literal-verbs`, `literal-verb-exempt`, `object-verbs`, `object-verb-exempt` |
| `business-term` | 경고 | `배상할 돈`처럼 보고서와 검토 의견에 맞지 않는 일상어입니다. `손해배상금`으로 씁니다. | `business-terms` |
| `hanja-word` | 경고 | `익일`처럼 어려운 한자어나 한자 관형사입니다. `다음 날`로 씁니다. | `hanja-words` |
| `colloquial` | 경고 | `되게`, `근데`처럼 대화에서 쓰는 표현입니다. `매우`, `그런데`로 씁니다. | `colloquial-words` |
| `formal-word` | 경고 | `날수`, `까닭`, `잣대`처럼 문서에 더 알맞은 말이 있는 낱말입니다. 각각 `일수`, `이유`, `기준`으로 씁니다. | `formal-words` |
| `native-verb` | 경고 | `오류가 나다`, `견주다`, `나쁘다`, `들여다보다`, `손보다`처럼 더 분명한 말로 수정할 동사와 형용사입니다. 건강이나 날씨를 말하는 `나쁘다`는 수정하지 않습니다. | `native-verbs`, `native-verb-subjects` |
| `figurative` | 경고 | `해외 진출의 마중물`처럼 업무 글에 맞지 않는 비유 표현입니다. 실제로 일어난 일이나 대상의 이름으로 씁니다. 글자 그대로의 뜻으로 썼으면 수정하지 않습니다. | `figurative-words` |
| `cliche` | 경고 | `시사하는 바가 크다`처럼 새 정보 없이 습관처럼 쓰는 표현입니다. 삭제하거나 알 수 있는 사실로 씁니다. | `cliches` |
| `inline-formula` | 경고 | 문장 안에 쓴 계산식 가운데 답이나 금액이 든 식입니다. 결과만 씁니다. | `max-figures-per-sentence` |
| `figure-crowding` | 경고 | 수치가 네 개 이상 든 문장입니다. 날짜, 시각, 버전, 번호는 수치에서 제외합니다. | `max-figures-per-sentence` |
| `long-parenthesis` | 경고 | 안에 든 글이 공백을 빼고 40자를 넘는 괄호입니다. 괄호 안의 글은 별도의 문장으로 씁니다. | `max-parenthesis-chars` |
| `label-paragraph` | 경고 | `원인:` 같은 이름표 뒤에 두 문장 이상을 이어 쓴 문단입니다. 이름표를 삭제하고 문장으로 씁니다. | `max-label-sentences` |
| `adverb-after-reason` | 경고 | `~때문입니다`로 끝난 문장 바로 뒤에서 `그래서`로 시작한 문장입니다. 앞의 일이 뒤의 일의 원인이면 수정하지 않습니다. | `reason-endings`, `result-adverbs` |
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
| `repeated-phrase` | 경고 | 문단, 목록 항목, 표의 행 하나에서 `결국`, `다양한` 같은 표현을 정한 횟수보다 많이 쓴 곳입니다. | `max-repeats-per-unit` |
| `repeated-gloss` | 경고 | 같은 영어 용어를 괄호로 두 번 이상 덧붙인 글입니다. | `max-repeated-english-gloss` |
| `bound-english` | 경고 | 조사가 붙은 영어 낱말이 한도보다 많은 문장입니다. 기본 한도가 0이므로 찾지 않습니다. | `max-bound-english-per-sentence` |
| `inclusive-term` | 경고 | `블랙리스트`처럼 차별로 읽힐 수 있는 용어입니다. `Blocklist`로 씁니다. | `inclusive-terms` |
| `hybrid-negation` | 경고 | `비blocking`처럼 한글 부정 접두사를 붙인 영어 낱말입니다. | `negation-prefixes` |
| `unexplained-term` | 오류 | 처음 나올 때 뜻을 설명하지 않은 용어입니다. 기본값에는 용어가 없으므로 찾지 않습니다. | `needs-gloss` |
| `flattery` | 답변에서만 오류 | `좋은 질문입니다`처럼 질문이나 지적을 칭찬하는 문장, 사용자를 추켜세우는 문장, `감정은 정당합니다`처럼 사용자의 감정에 동조하는 문장입니다. 삭제합니다. | `flattery-openers` |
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
| `wording-requests` | 사용자의 요청에 이 낱말이 있으면 글을 다듬어 달라는 요청으로 봅니다. 답변의 음차와 콜론을 변경하지 않고, 실무 표현은 작업 결과를 보고한 문장에서만, 과거형은 인용한 표현이 있는 작업 보고에서만 변경합니다. 말투와 콜론도 검사하지 않습니다. |
| `general-reader-requests` | 사용자의 요청에 이 낱말이 있으면 일반 독자가 읽을 글을 써 달라는 요청으로 봅니다. 답변의 IT 용어, 보고서 용어, 콜론을 검사하지 않습니다. 실무 표현과 과거형은 인용한 표현이 있는 작업 보고에서만 변경합니다. |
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
| `term-exempt` | IT 용어, 보고서 용어, 문어체, 비유 표현, 상투적인 표현, 반복 표현 규칙에서 통과시킬 구절입니다. `카카오 로그인` 같은 제품 이름을 적습니다. 찾은 말 전체가 구절 안에 들어 있어야 통과합니다. 다만, 기본형으로 적은 동사나 끝에 `-`를 붙인 항목으로 찾은 말은 구절 안에서 시작하기만 하면 통과하므로 `어깨를 짓`처럼 앞부분만 적어도 됩니다. `핵심은 ~ -입니다`처럼 앞말과 뒷말을 함께 적은 항목은 둘 가운데 하나만 구절 안에 들어 있어도 통과합니다. |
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
| `translationese-exempt` | `법에 의해`처럼 번역투로 보지 않을 구절입니다. 찾은 말이 이 구절 안에서 시작하면 통과하므로 구절의 앞부분만 적어도 됩니다. |
| `literal-verbs` | 영어 동사나 표현을 그대로 옮긴 말과 대신 쓸 표현입니다. `강력한 이해=충분한 이해`처럼 적습니다. |
| `literal-verb-exempt` | `literal-verbs`의 `@latin:` 항목에서 통과시킬 영어 목적어입니다. 예를 들어 `plan을 세우다`가 통과합니다. |
| `object-verbs` | 정해 둔 목적어와 함께 쓸 때만 찾을 동사입니다. `고객>데려오다=유치합니다`처럼 적습니다. 목적어와 동사 사이에 낱말이 두 개까지 있어도 찾습니다. |
| `object-verb-exempt` | `object-verbs`의 동사가 들어 있어도 통과시킬 구절입니다. |
| `double-passive` | 이중 피동이 되는 어간과 대신 쓸 어간입니다. `보여=보이`는 `보여지다`를 찾아 `보이다`로 안내합니다. |
| `calques` | 영어를 낱말 단위로 옮겨 만든 말과 대신 쓸 말입니다. 정상 쓰임이 없는 말만 적습니다. |
| `business-terms` | 보고서에 맞지 않는 일상어와 정식 용어입니다. `배상할 돈=손해배상금`처럼 적습니다. |
| `work-expressions` | 실무 표현으로 변경할 말입니다. `고치다=수정하다`처럼 기본형으로 적으면 활용형까지 변경합니다. 동사 대신 쓸 말은 `하다`, `되다`, `지다`로 끝나야 합니다. |
| `work-expression-contexts` | 함께 쓴 말에 따라 다르게 변경할 말입니다. 형식은 [함께 쓴 말에 따른 치환](#함께-쓴-말에-따른-치환)에 있습니다. |
| `work-expression-exempt` | 실무 표현으로 변경하지 않을 구절이나 목적어입니다. `생각`을 적으면 `생각을 바꾸다`를 변경하지 않고, `지켜보는 가운데`를 적으면 그 안의 `지켜보는`을 변경하지 않습니다. |
| `past-tense-forms` | 답변과 메시지의 합니다체 문장에서 변경할 과거형입니다. `했=하였`처럼 적고, 변경하지 않을 말은 `감사했=`처럼 `=` 뒤를 비웁니다. |
| `hanja-words`, `colloquial-words`, `formal-words` | 어려운 한자어, 구어, 문서에 맞지 않는 낱말과 대신 쓸 말입니다. `익일=다음 날`처럼 적습니다. |
| `figurative-words` | 업무 글에 맞지 않는 비유 표현과 대신 쓸 말입니다. `버팀목이 되다=도움이 되다`처럼 적습니다. |
| `cliches` | 새 정보 없이 습관처럼 쓰는 표현과 대신 쓸 말입니다. 삭제하면 되는 표현은 `놀랍게도=`처럼 `=` 뒤를 비웁니다. |
| `native-verbs` | `native-verb`로 보고할 동사와 형용사입니다. `손보다=수정하다`처럼 `=` 뒤에 대신 쓸 말이나 안내 문장을 적습니다. |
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
| `max-repeats-per-unit` | 문단, 목록 항목, 표의 행 하나에 쓸 수 있는 횟수를 정한 표현입니다. `결국=1`처럼 적고, 횟수를 합산할 표현은 `또한\|아울러=2`처럼 한 항목에 적습니다. 0을 적으면 그 표현을 찾지 않습니다. 규칙 전체를 해제하려면 이 키로 시작하는 줄을 모두 삭제하거나 값을 비웁니다. |
| `max-repeated-english-gloss` | 같은 영어 용어를 괄호로 덧붙일 수 있는 횟수입니다. |
| `max-bound-english-per-sentence` | 한 문장에서 조사를 붙여 쓸 수 있는 영어 낱말의 개수입니다. |
| `max-figures-per-sentence` | 한 문장에 쓸 수 있는 수치의 개수입니다. 0을 적으면 계산식도 검사하지 않습니다. |
| `max-parenthesis-chars` | 괄호 하나에 쓸 수 있는 글자 수입니다. 공백은 글자 수에서 제외합니다. |
| `max-label-sentences` | 이름표 뒤에 이어 쓸 수 있는 문장의 개수입니다. |
| `flattery-openers` | 답변에서 찾을 표현입니다. 칭찬하거나 사용자의 감정에 동조하는 표현을 적습니다. |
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

다음 표에서 낱말 표는 `banned-transliteration`, `ambiguous-transliteration`, `banned-translation`, `hanja-words`, `colloquial-words`, `formal-words`, `business-terms`, `figurative-words`, `cliches`를 말합니다. `max-repeats-per-unit`에도 낱말 표의 표기를 사용하지만 `=` 뒤에는 횟수를 적습니다.

| 표기 | 뜻 | 사용하는 키 |
| --- | --- | --- |
| `배포=deploy` | 앞의 말을 찾아 뒤의 말로 수정하게 합니다. | 대신 쓸 말을 적는 모든 키 |
| `훅\|후크=hook` | 여러 표기를 한 항목에 적습니다. | 낱말 표, `translationese-patterns`, `literal-verbs`, `object-verbs`, `native-verbs` |
| `풀 리퀘스트=pull request 또는 PR` | 대신 쓸 말이 여럿입니다. | 낱말 표, `translationese-patterns`, `translationese-headings`, `literal-verbs`, `object-verbs`, `native-verbs` |
| `갈래=뜻에 맞게 수정합니다.` | 마침표로 끝나는 문장을 적으면 그 문장을 안내로 보여 줍니다. | 낱말 표, `translationese-patterns`, `literal-verbs`, `object-verbs`, `native-verbs` |
| `놀랍게도=` | 대신 쓸 말 없이 찾은 표현만 알립니다. | 낱말 표, `translationese-patterns`, `literal-verbs`, `object-verbs`, `native-verbs` |
| `_타=다른` | 조사나 어미 없이 홀로 쓴 낱말만 찾습니다. | 낱말 표 |
| `^본=이` | 홀로 쓴 낱말 가운데 문장 첫머리에 있는 것만 찾습니다. 바로 뒤에 쉼표를 찍은 낱말도 찾습니다. | 낱말 표 |
| `-구요=-고요` | 앞말에 붙여 쓴 말만 찾습니다. | 낱말 표 |
| `물어내-=배상하다` | 이 글자로 시작하는 말을 모두 찾습니다. | 낱말 표, `native-verbs`, `native-verb-bound-nouns`, `bot-self-words` |
| `-의 여정-=과정` | 앞말에 붙여 쓴 말 가운데 이 글자로 시작하는 말을 모두 찾습니다. 예를 들어 `성장의 여정을`을 찾습니다. | 낱말 표 |
| `핵심은 ~ -입니다=내용을 바로 씁니다.` | 한 문장에서 앞말 뒤 80자 안에 뒷말이 나오는 곳을 찾습니다. 앞말과 뒷말에도 `\|`로 여러 말을 적을 수 있습니다. | 낱말 표 |
| `버팀목이 되다=도움이 되다` | 동사나 형용사를 기본형으로 적으면 `버팀목이 되었습니다` 같은 활용형까지 찾습니다. `돕다`, `짓다`, `긋다`처럼 불규칙하게 활용하는 동사와 활용할 때 `으`가 빠지는 동사 가운데 `치르다`, `따르다`, `잠그다` 등은 일부 활용형을 찾지 못하므로 활용형을 직접 적습니다. | `figurative-words`, `cliches`, `max-repeats-per-unit`, `literal-verbs`, `object-verbs`의 동사, `@subject:`를 붙이지 않고 한 낱말로 적은 `native-verbs` |
| `결국=1` | 문단, 목록 항목, 표의 행 하나에 쓸 수 있는 횟수를 적습니다. | `max-repeats-per-unit` |
| `@latin:세우=실행합니다` | 영어 낱말이 목적어일 때만 찾습니다. | `literal-verbs` |
| `@subject:생기-=발생하다` | `native-verb-subjects`의 낱말이 주어일 때만 찾습니다. | `native-verbs` |
| `skill\|agent>부르=호출합니다` | `>` 앞의 말이 목적어일 때만 찾습니다. | `object-verbs` |

```korean-style-rules
advisory-rules: translationese, literal-verb, comma-per-sentence, comma-segment-length, comma-after-conjunctive-adverb, comma-after-connective, sentence-too-long, nominalization, demonstrative-density, suffix-jeok-density, particle-ui-density, redundant-plural, bound-english, repeated-gloss, bold-density, contrast-density, inclusive-term, hybrid-negation, korean-required, ambiguous-transliteration, loose-translation, adverb-after-reason, hanja-word, colloquial, formal-word, native-verb, inline-formula, figure-crowding, long-parenthesis, label-paragraph, business-term, figurative, cliche, repeated-phrase
review-rules: translationese, literal-verb, redundant-plural, comma-after-conjunctive-adverb, hybrid-negation, inclusive-term, sentence-too-long, adverb-after-reason, hanja-word, colloquial, formal-word, native-verb, inline-formula, figure-crowding, long-parenthesis, label-paragraph, business-term, figurative, cliche, repeated-phrase
chat-advisory-rules: transliteration, lowercase-start, currency-notation, heading-form
auto-replace-rules: loanword-spelling, required-spelling, known-typo
message-replace-rules: transliteration, work-expression, past-tense, colon
wording-requests: 다듬, 교정, 윤문, 번역, 맞춤법, 띄어쓰기, 표기, 퇴고, 첨삭, 문구, 오탈자, 자연스럽게 고쳐, 자연스럽게 수정, 매끄럽게 고쳐, 매끄럽게 수정, 어색한 표현, 어색한 문장, 어색한 글, 글을 고쳐, 글 고쳐, 문장을 고쳐, 문장 고쳐, 메일을 고쳐, 메일 고쳐
general-reader-requests: 공지, 안내문, 약관, 처리방침, 보도자료, 광고, 홍보, 뉴스레터, 도움말, 고객 안내, 고객에게 보낼, 이용자에게 보낼, 개발자가 아닌, 비개발, 전 직원, 임직원
register-requests: 합니다체, 해요체, 해라체, 반말, 평어, 존댓말, 구어체, 말투로, 말투는, 어투로, 친근하게
register: 합니다체
banned-address: 당신
imperative-endings: 하십시오, 하시오, 해라, 하라, 해줘, 해봐, 하세요, 하십쇼
imperative-exempt: 안녕하세요, 아니다, 감사합니다, 죄송합니다
flattery-openers: 좋은 질문입니다, 좋은 질문이네요, 좋은 질문이십니다, 좋은 지적입니다, 좋은 지적이네요, 좋은 지적이십니다, 훌륭한 질문입니다, 훌륭한 지적입니다, 정확한 지적입니다, 예리한 질문입니다, 아주 중요한 질문입니다
flattery-openers: 핵심을 찌르는 질문, 핵심을 찌르셨, 핵심을 찔렀, 예리하십니다, 예리하시네요, 예리한 지적입니다, 예리한 지적이네요, 깊은 질문입니다, 깊은 질문이네요, 깊은 질문이에요, 깊이 있는 질문입니다, 날카로운 질문입니다, 날카로운 질문이네요, 날카로운 지적입니다, 날카로운 지적이네요, 감정은 정당합니다, 감정은 정당해, 분노는 정당합니다, 분노는 정당해, 상위 1% 사용자입니다, 상위 1% 사용자이십니다, 상위 1% 사용자뿐
filler-phrases: 도움이 되었기를 바, 도움이 되셨기를 바, 도움이 됐기를 바, 도움이 되기를 바, 도움이 되길 바, 도움이 되었길 바, 도움이 되셨길 바, 도움이 됐길 바, 도움이 되었으면 좋겠, 도움이 되셨으면 좋겠, 도움이 됐으면 좋겠
filler-phrases: 언제든지 물어, 언제든 물어, 편하게 물어, 언제든지 질문해, 언제든 질문해, 편하게 질문해, 언제든지 말씀해, 언제든 말씀해, 편하게 말씀해, 기꺼이 도와
offer-conditions: 원하시면, 원하신다면, 원하실 경우, 원하시는 경우, 필요하시면, 필요하신 경우, 필요하다면, 필요하면, 괜찮으시다면, 괜찮다면, 주시면, 원한다면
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
answer-rewrite-rules: inline-formula, figure-crowding, long-parenthesis, label-paragraph, business-term, translationese, literal-verb, native-verb, formal-word, hanja-word, colloquial, figurative, cliche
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
translationese-patterns: 진행을 통해=~하여, 진행을 통하여=~하여, 수행을 통해=~하여, 수행을 통하여=~하여, 에 의하여=행위자를 붙인 피동문이면 행위자를 주어로 삼아 능동문으로 수정합니다. 근거를 뜻하는 말이면 수정하지 않습니다., 에 의해=행위자를 붙인 피동문이면 행위자를 주어로 삼아 능동문으로 수정합니다. 근거를 뜻하는 말이면 수정하지 않습니다.
translationese-patterns: 함에 있어=~할 때, 음에 있어=~할 때, 기간 동안=기간, 매주마다=매주, 매달마다=매달, 매년마다=매년, 매일마다=매일, 았었=았, 었었=었, 하지 않으면 안 된=해야 한, 하지 않으면 안 됩=해야 합, 것이 가능하=~할 수 있, 것이 가능합=~할 수 있습, 것이 가능했=~할 수 있었, 라고 생각된=라고 봅니, 라고 생각됩=라고 봅니, 에 위치하=에 있, 에 위치합=에 있습, 을 가지고 있=이 있, 를 가지고 있=가 있, 를 가능하게=~할 수 있게, 을 가능하게=~할 수 있게, 는 것을 허용=~할 수 있습니다, 는 것을 보장=반드시 ~합니다, 아무리 강조해도 지나치지 않=중요하다고 판단한 근거를 씁니다., 코드 밖에서=코드가 아닌 사용자가 직접, 어떤 모양으로=어떻게 또는 어떤 형식으로, 돌고 있=실행되고 있, 도는 중=실행 중, 돕니다=실행됩니다, 돌지 않=실행되지 않, 도는지=실행되는지, 돌았습=실행됐습, 시험용=test용, 시험 파일=test 파일, 시험 데이터=test data, 시험 data=test data, 승인을 묻=승인을 요청하, 승인을 물=승인을 요청하, 허가 여부를 답해 주=무엇을 허가해야 하는지 밝혀 `~을 허가해 주십시오`처럼 직접 요청합니다., 허가 여부를 답변해 주=무엇을 허가해야 하는지 밝혀 `~을 허가해 주십시오`처럼 직접 요청합니다., 허가 여부를 알려 주십=무엇을 허가해야 하는지 밝혀 `~을 허가해 주십시오`처럼 직접 요청합니다., 허가 여부를 알려 주시=무엇을 허가해야 하는지 밝혀 `~을 허가해 주십시오`처럼 직접 요청합니다., 허가 여부를 알려 주세=무엇을 허가해야 하는지 밝혀 `~을 허가해 주십시오`처럼 직접 요청합니다., 허가 여부를 말씀해 주=무엇을 허가해야 하는지 밝혀 `~을 허가해 주십시오`처럼 직접 요청합니다., 승인 여부를 답해 주=무엇을 승인해야 하는지 밝혀 `~을 승인해 주십시오`처럼 직접 요청합니다., 승인 여부를 답변해 주=무엇을 승인해야 하는지 밝혀 `~을 승인해 주십시오`처럼 직접 요청합니다., 승인 여부를 말씀해 주=무엇을 승인해야 하는지 밝혀 `~을 승인해 주십시오`처럼 직접 요청합니다., 갈래=병렬로 나눈 작업을 가리키면 subagent나 worktree처럼 그 대상을 부르는 말로 수정합니다. 하나에서 갈라져 나간 부분이나 그 수를 뜻하면 수정하지 않습니다.
translationese-patterns: 에 다름 아니|에 다름아니=~입니다, 라고 할 수 있습|라고 할 수 있다|라고 할 수 있겠|이라 할 수 있|라고 볼 수 있습|라고 볼 수 있다|다고 할 수 있습|다고 할 수 있다|다고 할 수 있겠|다고 볼 수 있습|다고 볼 수 있다=단정할 수 있으면 `~입니다`로 씁니다. 판단을 유보하는 뜻이면 수정하지 않습니다., 라 하겠습니다|라 하겠다|라 할 것입니다|라 할 것이다=입니다, 가능성이 있을 수 있=가능성이 있, 수 있을 것으로 보인|수 있을 것으로 보입|수 있을 것으로 보여=`~할 수 있습니다`나 `~할 것으로 예상됩니다` 가운데 하나로 씁니다., 라고 여겨지|라고 여겨진|라고 여겨집|라고 여겨졌|로 여겨지|로 여겨진|로 여겨집|로 여겨졌=라고 봅니다 또는 로 봅니다, 라고 알려진=라고 하는, 라고 일컬어지|로 일컬어지|로 일컬어진=라고 하는, 것으로 진행하겠|걸로 진행하겠=하겠
translationese-patterns: 이 이루어지|가 이루어지|이 이루어진|가 이루어진|이 이루어집|가 이루어집|이 이루어질|가 이루어질|이 이루어져|가 이루어져|이 이루어졌|가 이루어졌|이 이뤄지|가 이뤄지|이 이뤄진|가 이뤄진|이 이뤄집|가 이뤄집|이 이뤄질|가 이뤄질|이 이뤄져|가 이뤄져|이 이뤄졌|가 이뤄졌=누가 무엇을 하는지 밝혀 `검토합니다`처럼 동사로 씁니다., 을 가집니|를 가집니|을 가진다|를 가진다|을 가지는|를 가지는|을 가지며|를 가지며|을 가지도록|를 가지도록=이 있습니다 또는 가 있습니다
translationese-exempt: 법에 의해, 법에 의하여, 법률에 의해, 법률에 의하여, 법령에 의해, 법령에 의하여, 규정에 의해, 규정에 의하여, 약관에 의해, 약관에 의하여, 계약에 의해, 계약에 의하여, 조약에 의해, 조약에 의하여, 협약에 의해, 협약에 의하여, 조례에 의해, 조례에 의하여, 판결에 의해, 판결에 의하여, 원칙에 의해, 원칙에 의하여, 정책에 의해, 정책에 의하여
translationese-exempt: 갈래로 나, 갈래로 갈, 갈래가 나뉘, 갈래가 나뉜, 갈래가 나뉠, 갈래가 나뉩, 갈래를 나누, 갈래를 나눠, 갈래를 나눈, 갈래를 나눌, 갈래를 나눕, 갈래를 나눴, 갈래갈래, 갈래길, 문학 갈래, 문학의 갈래
translationese-exempt: 합의가 이루, 거래가 이루, 소원이 이루, 꿈이 이루, 사랑이 이루, 관심을 가, 흥미를 가, 호기심을 가, 의문을 가, 자부심을 가, 자신감을 가, 책임감을 가, 여유를 가, 시간을 가, 희망을 가, 회의를 가, 간담회를 가, 모임을 가, 만남을 가, 면담을 가, 미팅을 가, 행사를 가, 자리를 가, 워크숍을 가, 세미나를 가, 인터뷰를 가, 기자 회견을 가, 기자회견을 가
translationese-headings: 왜=문제 및 원인 또는 배경
literal-verbs: @latin:세우|세워|세웁|세운|세울|세웠|세움=띄우거나 실행합니다, 서버를 세우|서버를 세웁|서버를 세워|서버를 세웠=server를 띄우거나 실행합니다, 환경을 세우|환경을 세웁|환경을 세웠=환경을 구성합니다, 시스템을 세우|시스템을 세웁|시스템을 세웠=시스템을 구축합니다, 빛을 발하=돋보입니다, 자리를 차지하=쓰입니다, 결정을 만드|결정을 만들|결정을 만듭|결정을 만들었=결정을 내립니다
literal-verbs: 센 값|센 횟수|센 개수|센 건수|센 결과=집계한 또는 계산한 또는 확인한
literal-verbs: @latin:더하고|더하면|더하는|더하려|더하지|더하여|더하자|더하겠|더해|더한|더할지|더할 수|더할 때|더할 예정|더할 계획|더할 거|더할 겁|더할까|더했|더하였|더합=추가합니다
literal-verbs: 미룹|미뤘|미루었|미루고|미루며|미루면|미루지|미루기|미루자|미루게|미루는|미루니|미루려|미루겠|미루던|미루도록|미룬|미룰|미뤄야|미뤄도|미뤄서|미뤄 두|미뤄 둡|미뤄 둔|미뤄 둘|미뤄 뒀|미뤄두|미뤄둡|미뤄둔|미뤄둘|미뤄뒀|미뤄 놓|미뤄 놨|미뤄놓|미뤄놨|미뤄 왔|미뤄 온|미뤄왔|미뤄온|미뤄 주|미뤄주|미뤄지|미뤄진|미뤄질|미뤄집|미뤄졌|미루어야|미루어도|미루어서|미루어 두|미루어 둡|미루어 둔|미루어 둘|미루어 뒀|미루어두|미루어 놓|미루어 왔|미루어 온|미루어 주|미루어지|미루어진|미루어질|미루어집|미루어졌=무엇을 나중으로 넘기는지 밝혀 `삭제를 보류합니다`나 `일정을 연기합니다`처럼 수정합니다.
literal-verbs: 정보에 입각하여|정보에 입각해=정보를 바탕으로, 정보에 입각한|정보에 기반한 결정|정보에 기반한 선택|정보에 기반한 판단=`정보를 바탕으로 결정합니다`처럼 동사로 씁니다., 강력한 이해|견고한 이해|탄탄한 이해=충분한 이해, 견고한 파트너십=긴밀한 협력 관계, 성공적으로 이해|성공적으로 적응|성공적으로 대응|성공적으로 해결|성공적으로 완료|성공적으로 수행|성공적으로 처리|성공적으로 실행|성공적으로 적용|성공적으로 저장|성공적으로 생성=`성공적으로`를 빼고 `완료하였습니다`처럼 동사만 씁니다., 매력적인 증거|매력적인 근거|매력적인 논거|매력적인 주장|매력적인 이유=`매력적인`을 `설득력 있는`으로 수정합니다., 뉘앙스 있는|뉘앙스 있게|뉘앙스가 있는 접근|뉘앙스를 살린 분석|미묘한 접근|섬세한 접근|미묘한 균형=세부 차이까지 고려했다는 뜻이면 무엇을 고려했는지 씁니다., 관련성 있는 조언|관련성 높은 조언|관련성이 높은 조언|관련성이 있는 조언|관련성 높은 사례|관련성이 높은 사례|관련성 있는 사례|관련성이 있는 사례|관련성 높은 정보|관련성이 높은 정보|관련성 있는 정보|관련성이 있는 정보=꾸미는 말을 `상황에 맞는`이나 `관련 있는`으로 수정합니다.
literal-verbs: 실행 가능한 통찰|실행 가능한 인사이트|실행 가능한 시사점|실행 가능한 조언|실행가능한 통찰|실행가능한 조언=`실행 가능한`을 `바로 적용할 수 있는`으로 수정합니다., 사려 깊은 고려|사려 깊은 접근|사려 깊은 논의|사려깊은=`사려 깊은`을 `신중한`으로 수정합니다., 사려 깊게|사려깊게=신중하게, 심오한 영향|심오한 함의|심오한 의미=큰 영향 또는 중요한 의미, 심오한 통찰=무엇을 알게 되었는지 씁니다., 긍정적인 결과를 생성하다|좋은 결과를 생성하다=좋은 결과를 얻습니다, 매끄러운 연동|매끄러운 통합|매끄러운 전환|매끄러운 협업|매끄러운 경험|매끄럽게 연동|매끄럽게 통합|매끄럽게 전환|매끄럽게 연결|매끄럽게 협업|매끄럽게 동작|매끄럽게 작동|과정이 매끄럽|전환이 매끄럽|연동이 매끄럽|통합이 매끄럽=`중단 없이 전환됩니다`처럼 실제 동작을 씁니다., 방어 가능한 주장|방어 가능한 해석|방어 가능한 결론=`방어 가능한`을 `근거가 충분한`으로 수정합니다.
literal-verbs: 도전에 직면하다|도전 과제에 직면하다=어떤 문제인지 씁니다., 뜻이 생기다|의미가 생기다=의미가 있습니다, 기회가 주어지다=기회를 얻습니다 또는 할 수 있습니다, 깨달을 수 있었|배울 수 있었|느낄 수 있었=깨달았습니다 또는 배웠습니다 또는 느꼈습니다, 찾아졌|찾아진|찾아집=찾았습니다 또는 확인했습니다, 보내 놓고 잊|보내놓고 잊=응답을 기다리지 않고 보냅니다, 티어가 산 것|요금제가 산 것|등급이 산 것=요금제에 포함된 것, 에서 넘어진 것=실수한 내용이면 무엇을 잘못했는지 씁니다. 실제로 넘어졌다는 뜻이면 수정하지 않습니다., 본 상태가 되=무엇을 확인했는지 씁니다., 지금 참인=현재도 맞는, 오늘의 동작|오늘의 구조|오늘의 구현|오늘 동작하는 방식=현재 동작 또는 현재 구조, 하나만 가져간다면|하나만 가져가신다면|하나만 가져가야 한다면=가장 중요한 내용은, seamless하|Seamless하|seamless한|Seamless한|robust하|Robust하|robust한|Robust한|leverage하|Leverage하|leverage해|leverage한|leverage할=뜻에 맞는 한국어 동사나 형용사로 씁니다.
object-verbs: 테스트|항목|줄|행|표|절|문단|문장|목록|기능|화면|버튼|메뉴|권한|조건|옵션|플래그|설정|단계|규칙|검사|안내|알림|문구|저장소|파일|함수|패키지|라이브러리|의존성|예시|경우|필드|키|표시|링크|탭|정보|이름|요청|개|가지|건|곳>더하고|더하면|더하는|더하려|더하지|더하여|더하자|더하겠|더해|더한|더할지|더할 수|더할 때|더할 예정|더할 계획|더할 거|더할 겁|더할까|더했|더하였|더합=추가합니다, 효과|성능|사용량|전송량|처리량|트래픽|비용|대역폭|규모|용량|부하|지표|영향>재지|재고 있|재려|잰|잴|잽니|쟀|재었|재야|재서|재면|재 보|재 봤|재 볼|재겠=측정합니다
object-verbs: 개수|수|횟수|건수|줄|글자|문자|낱말|어절|문장|문단|단어|항목|요청|응답|답변|오류|경고|위반|호출|실패|성공|파일|행|결과|빈도|token|사용자|방문자|접속|개|건|번>셉니다|셉니까|셌|세었|셀 수 있|셀 수도|셀 때|셀지|세어|세는|세려|세야|세겠|센다=집계합니다 또는 계산합니다 또는 확인합니다
object-verbs: skill|agent|subagent|model|tool|API|hook|webhook|script|module|method|function|constructor|handler|callback|endpoint|plugin|workflow|library|server|CLI|LLM|SDK|command|함수|메서드|생성자|도구|명령|명령어|프로그램|검사기|라이브러리|모듈|스크립트|스킬|에이전트|서브에이전트|모델|훅|서버|핸들러|콜백|엔드포인트|플러그인|워크플로|워크플로우>부르|부른|부를|부릅|부름|불러|불렀=실행한다는 뜻이면 `호출하다`로 수정합니다.
object-verbs: 잠재력|역량|창의성>잠금 해제하다|잠금해제하다|해방하다|해방시키다=발휘합니다, 가능성>잠금 해제하다|잠금해제하다|해방하다|해방시키다=확대합니다, 생산성>잠금 해제하다|잠금해제하다|해방하다|해방시키다=개선합니다, 생각|논리|문장|메시지|질문|문제의식|감각|사고>벼리다=다듬습니다, 교훈|의미|가치|통찰|이야기>건져 올리다|건져올리다|길어 내다|길어내다=찾습니다, 질문|의문|문제의식|모순>품다=질문이나 모순이 있다고 씁니다., 질문|화두|메시지|언어>건네다=질문합니다 또는 전달합니다, 조언|위로>건네다=조언합니다 또는 위로합니다, 마음|생각|뜻|기억>포개다=함께 생각합니다, 인식|시각|시야|안목>틔우다=넓힙니다, 이해|인식|공감|연결>구축하다=`이해합니다`처럼 앞의 낱말을 동사로 씁니다., 공감|관심|신뢰|성과>생성하다=얻습니다, 성과|가치|효과|경험>전달하다=냅니다 또는 제공합니다, 성공|균형>달성하다=성공합니다 또는 균형을 맞춥니다, 혜택|이점|할인|효과>경험하다=받습니다 또는 얻습니다, 경험>최적화하다|향상하다|향상시키다=개선합니다, 고민|생각|성찰>진행하다=고민합니다 또는 생각합니다, 산책|식사|독서|휴식|운동|청소|쇼핑|주문|구매|결제>수행하다=`산책합니다`처럼 동사로 씁니다., 공감|이해|소통>도모하다=돕습니다, 업무|활동>영위하다=합니다, 일상>영위하다=보냅니다, 혜택>향유하다=받습니다, 편의|결실|여유>향유하다=누립니다, 색깔|개성|매력>발휘하다=드러냅니다, 이해|공감|몰입|참여>견인하다=유도합니다 또는 돕습니다, 효과|효율>선사하다=효과가 있습니다 또는 효율이 높아집니다, 편리함|즐거움|여유|경험>선사하다=제공합니다, 습관|일상|루틴|글쓰기>고도화하다=개선합니다
object-verbs: 도전|도전 과제>해결하다|풀어|풀었|푸는|풀기|풀려=문제를 해결합니다, 질문|우려|요구|니즈|불안>해결하다=답합니다 또는 반영합니다 또는 해소합니다, 영향|차이|변화>만들다|만들어 내다|만들어내다=영향을 줍니다 또는 달라집니다, 미래|삶>형성하다|빚다=결정합니다, 경험>형성하다|빚다=무엇을 경험하는지 씁니다., 의무|책임|규제|해석|부담|설명>얹다=부과합니다 또는 추가합니다, 근거|의견|설명|자료|내용>보태다=추가합니다, 결정권|해답|답>쥐다=있습니다 또는 압니다, 질문|고민>붙들다=계속 생각합니다, 불확실성|변화|복잡성|시대>항해하다=대응합니다, 시장|변화|불확실성|시대>헤쳐 나가다|헤쳐나가다=대응합니다, 취약점|버그|bug|구멍|문제>닫다=수정합니다 또는 해결합니다, 예산|인력>돌리다=다시 배정합니다, 사용자|고객|이용자|회원|가입자|방문자>데려오다=유치합니다, 의견|목소리|가치|철학|경험>녹이다|녹여 내다|녹여내다=반영합니다, 원칙|가치|문화>주입하다=적용합니다, 예외>봉인하다=차단합니다, 범위|일정|요구사항|스펙|사양|디자인>잠그|잠가|잠갔|잠근|잠글|잠급=확정합니다, 문제>녹이다|녹여 버리다=해결합니다, 관계|미래|삶|일상|시간|급여|문화>설계하다=계획합니다 또는 정합니다, 변화|개선|향상|혁신|성장|발전>가져오다|가져다주다|가져다 주다=무엇이 어떻게 달라지는지 `응답 시간이 단축됩니다`처럼 씁니다., 발판|토대|초석|주춧돌|교두보>마련하다|놓다|다지다|쌓다=기반을 마련합니다, 지평|활로>열다=무엇을 처음 할 수 있게 되었는지 씁니다., 코드|기능|절차|단계|설정|의존성|로직|조건|문구|문장|표현|부분|항목>걷어내다|걷어 내다=삭제합니다, 값|설정|문구|주소|규칙|원칙|메시지>박다|박아 넣다|박아 두다|박아넣다=직접 적습니다 또는 고정합니다
object-verbs: 수정|삭제|추가|변경|개선|점검|검토|정리|분석|확인|교체|업데이트>수행하다=`수정합니다`처럼 앞의 낱말을 동사로 씁니다., 수정|삭제|추가|변경|개선|정리|확인|교체|업데이트>실시하다=`수정합니다`처럼 앞의 낱말을 동사로 씁니다., 수정 작업|삭제 작업|변경 작업|개선 작업|정리 작업|확인 작업|교체 작업|업데이트 작업|분석 작업|검토 작업|점검 작업>진행하다|수행하다|실시하다|완료하다|하다=`수정합니다`처럼 앞의 낱말을 동사로 씁니다.
object-verb-exempt: 사용자 경험을 최적화, 고객 경험을 최적화, 이용자 경험을 최적화, 사용자 경험을 향상, 고객 경험을 향상, 이용자 경험을 향상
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
banned-transliteration: 페이로드=payload, 메트릭=metric, 대시보드=dashboard, 노드=node
banned-transliteration: 서버리스=serverless, 온디맨드=on-demand, 웹 서버|웹서버=web server, 로드 밸런서|로드밸런서=load balancer, 오토 스케일링|오토스케일링=autoscaling, 헬스 체크|헬스체크=health check, 커넥션 풀|커넥션풀=connection pool, 커넥션=connection, 트랜잭션=transaction, 미들웨어=middleware, 웹훅=webhook, 웹소켓=WebSocket
banned-transliteration: 쿠버네티스=Kubernetes, 도커=Docker, 디버거=debugger, 라우팅=routing, 라우터=router, 파싱=parsing, 파서=parser, 인코딩=encoding, 디코딩=decoding, 페이지네이션=pagination, 네임스페이스=namespace, 레플리카=replica, 샤딩=sharding, 레지스트리=registry, 리다이렉트=redirect, 임베딩=embedding
everyday-loanwords: 모델, 옵션, 로그인, 로그아웃, 브라우저, 폴더, 테스트, 템플릿, 세션, 스크립트, 릴리스, 릴리즈, 파이프라인, 대시보드, 캐시, 캐쉬, 빌드, 프레임워크, 워크플로, 워크플로우, 컨텍스트, 노드, 인터페이스, 푸시, 푸쉬, 라이브러리, 토큰, 플러그인, 로그, 온디맨드, 레지스트리
ambiguous-transliteration: 리뷰=review, 클론=clone, 포크=fork, 패치=patch, 태그=tag, 번들=bundle, 커버리지=coverage, 클라이언트=client, 레코드=record, 테이블=table, 알람=alarm, 백업=backup, 쿠키=cookie
ambiguous-transliteration: 콘솔=console, 터미널=terminal, 훅|후크=hook, 스킬=skill, 에이전트=agent, 패키지=package, 컨테이너=container, 클러스터=cluster, 네트워크=network, 포트=port, 도메인=domain, 시크릿=secret, 프로세스=process, 스레드=thread
ambiguous-transliteration: 이벤트=event, 큐=queue, 워커=worker, 트리거=trigger, 스텝=step, 리소스=resource, 타깃|타겟=target, 스냅샷=snapshot, 타임아웃=timeout, 프로덕션=production
banned-translation: 저장소=repository, 배포=deploy, 병합=merge, 분기=branch, 끌어오기 요청=pull request 또는 PR, 매개변수=parameter, 인자=argument, 의존성=dependency, 인증서=certificate
term-exempt: 푸시 알림, 카카오 로그인, 네이버 로그인, 구글 로그인, 애플 로그인, 분기별, 분기마다, 이번 분기, 지난 분기, 다음 분기, 플러그인 하이브리드, 되게 하, 되게 했, 되게 해, 되게 한, 되게 할, 되게 합, 되게 만, 본 적, 본 것, 본 바, 본 대로, 본 뒤, 본 다음, 본 후, 타 보니, 타 봤, 타 보면, 타 봐, 타 볼, 어깨를 견주, 어깨를 견줘, 어깨를 견준, 어깨를 견줄, 어깨를 견줍, 어깨를 견줬, 건강에 나, 건강이 나, 몸에 나, 기분이 나, 기분 나, 날씨가 나, 나쁜 짓
term-exempt: 태피스트리 전시, 태피스트리 작품, 중세 태피스트리, 벽걸이 태피스트리, 카메라의 렌즈, 안경의 렌즈, 망원경의 렌즈, 현미경의 렌즈, 배관 이음매, 배관의 이음매, 배관 이음새, 배관의 이음새, 옷의 이음매, 옷의 이음새, 배의 닻, 선박의 닻, 앞의 디딤돌, 현관의 디딤돌, 마당의 디딤돌, 한옥의 디딤돌, 그래프의 두 축, 차트의 두 축, 좌표의 두 축, 좌표계의 두 축, 좌표계의 세 축, 배열의 두 축, 배열의 세 축, 두 축을 따라, 세 축을 따라, 건물의 두 기둥, 건물의 세 기둥, 건물의 네 기둥, 여러 겹의 종이, 여러 겹의 천, 여러 겹의 옷, 여러 겹의 포장, 여러 겹으로 포장, 여러 겹으로 접, 직선의 교차점, 곡선의 교차점, 도로의 교차점, 그래프의 교차점, 스마트폰의 나침반, 휴대폰의 나침반, 고객의 여정, 사용자의 여정, 이용자의 여정, 구매의 여정, 여행의 여정, 순례의 여정, 호출되는 흐름에서, 실행되는 흐름에서, 처리되는 흐름에서, 주파수에 공명, 진동수에 공명, 팀의 기둥 역할, 집안의 기둥 역할, 물을 길어, 우물에서 길어, 설 대목, 추석 대목, 명절 대목, 이중 잣대, 까닭 없이, 책임을 물음, 죄를 물음, 집안 내력, 법적 관점에서, 법적인 관점에서, 법적 측면에서, 법적인 측면에서, 한마디로 답, 한마디로 말하기, 한마디로 설명, 한마디로 정의, 입력 계약 번호, 입력 계약서
term-exempt: 톱니바퀴가 맞물, 톱니가 맞물, 기어가 맞물, 벽이 맞닿, 벽과 맞닿, 도로와 맞닿, 건물과 맞닿, 땅과 맞닿, 바다와 맞닿, 건물이 맞닿, 땅이 맞닿, 국경이 맞닿, 경계가 맞닿, 손이 맞닿, 어깨가 맞닿, 면이 맞닿, 선이 맞닿, 식물이 뿌리, 나무가 뿌리, 모종이 뿌리, 손으로 움켜, 주먹을 움켜, 배낭을 짊어, 가방을 짊어, 짐을 짊어, 지붕을 떠받, 천장을 떠받, 상판을 떠받, 기둥이 떠받, 맥을 짚, 이마를 짚, 지팡이를 짚, 벽을 짚, 땅을 짚, 바닥을 짚, 사진을 겹쳐, 이미지를 겹쳐, 도면을 겹쳐, 지도를 겹쳐, 그래프를 겹쳐, 화면을 겹쳐, 초를 넘어, 분을 넘어, 시간을 넘어, 일을 넘어, 개를 넘어, 건을 넘어, 명을 넘어, 번을 넘어, 줄을 넘어, 자를 넘어, 배를 넘어, 원을 넘어, 달러를 넘어, %를 넘어, 기준을 넘어, 한도를 넘어, 제한을 넘어, 용량을 넘어, 상한을 넘어, 상한선을 넘어, 범위를 넘어
term-exempt: 창을 들여다, 창문을 들여다, 창 안을 들여다, 현미경을 들여다, 망원경을 들여다, 거울을 들여다, 구멍을 들여다, 틈을 들여다, 우물을 들여다, 얼굴을 들여다, 안을 들여다, 속을 들여다, 마음을 들여다, 내면을 들여다, 세포를 들여다, 잡아 먹히, 잡아먹히
term-exempt: 머리를 손, 머리카락을 손, 정원을 손, 마당을 손, 텃밭을 손, 담장을 손, 울타리를 손, 문짝을 손, 가구를 손, 자전거를 손, 자동차를 손, 도로를 손, 다리를 손, 지붕을 손, 건물을 손, 집을 손, 배관을 손, 기계를 손, 장비를 손, 부품을 손, 배터리를 손, 전구를 손, 시계를 손, 프린터를 손, 복사기를 손, 에어컨을 손, 냉장고를 손, 세탁기를 손, 노트북을 손, 휴대폰을 손, 엘리베이터를 손, 보일러를 손, 길을 되짚, 걸음을 되짚, 발자국을 되짚, 음식을 곱씹, 밥을 곱씹, 고기를 곱씹, 껌을 곱씹, 보탬으로, 값어치를 하, 값어치를 한, 값어치를 할, 값어치를 합, 값어치를 해, 값어치를 했, 값어치를 톡톡히, 다음 걸음을 옮, 다음 걸음을 내디, 다음 걸음을 떼
term-exempt: 바로 이어, 서로 이어, 그대로 이어, 제대로 이어, 차례로 이어, 차례대로 이어, 순서대로 이어, 예정대로 이어, 계획대로 이어, 앞으로 이어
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
formal-words: 날수=일수, 되풀이=반복, 까닭에=~기 때문에, 까닭=이유, 보탬=도움, 도해=그림, 잣대=기준, 값어치=가치, 물음=질문, 다음 걸음=다음 단계, _두루=모두 또는 여러 곳에서, 내력=이력 또는 경위
figurative-words: -의 렌즈-|-라는 렌즈-|정책 렌즈|시장 렌즈|분석 렌즈|이론적 렌즈|비판적 렌즈=관점, 새로운 렌즈를 제공하다=다른 관점을 제시하다, 태피스트리=여러 요소의 조합, 이야기를 직조하다|의미를 직조하다|기억이 직조되다|시간이 직조되다=함께 구성하다, 닻 역할|전략의 닻|심리의 닻|신뢰의 닻|마음의 닻=기준, 닻이 되다|닻으로 삼다=기준이 되다 또는 기준으로 삼다, 이음매|이음새=연결 부분, 성능의 천장|성장의 천장|능력의 천장|품질의 천장|정확도의 천장|생산성의 천장|임금의 천장|성능 천장|성장 천장|임금 천장=한계, 성장이|성능이|실적이|임금이|생산성이|정확도가|매출이 ~ 천장에 부딪히다|천장에 닿다|천장에 막히다=한계에 이르다, 성장이|성능이|실적이|임금이|생산성이|정확도가|매출이 ~ 천장을 뚫다=이전 최고치를 넘다, 층위=단계 또는 수준, 다층적=여러 단계의, 한 겹 더|또 하나의 겹|여러 겹의|여러 겹으로|여러겹의|여러겹으로|의미가 한 겹씩|겹의 리스크|겹의 위험=여러 단계 또는 한 단계 더, 두 축|세 축|네 축|세 개의 축|네 개의 축|핵심 축|중심 축=`두 가지`나 `핵심 요소`처럼 실제로 가리키는 대상을 씁니다., 한 축을 이루다|한 축을 담당하다|한 축을 맡다=역할을 하다, 제도의|논의의|논쟁의|정책의 ~ 모서리=예외 상황 또는 문제, 해석의 공간|논의의 공간|성장의 공간|사유의 공간|재량의 공간|협상의 공간|개입할 공간=여지
figurative-words: -의 교차점-|교차점에 서다|교차점에 있-|시장의 교차로|기술이 만나는 지점|현실이 만나는 지점=무엇과 무엇이 함께 쓰이는지 밝혀 씁니다., 두 기둥|세 기둥|네 기둥|두 개의 기둥|세 개의 기둥|네 개의 기둥|핵심 기둥|정책 기둥|기둥 역할=핵심 요소, 이 칸에서 할|이 칸에서 하는=이 단계에서 할, 이 칸에서 ~ 할 일=이 단계에서 할 일, 기술 레이어|제도 레이어|정책 레이어|업무 레이어|조직 레이어=단계 또는 영역, 현실의 틈|현실 사이의 틈=차이, 틈을 파고들다=무엇이 부족해서 어떻게 했는지 씁니다., 판단의 자리|질문의 자리|사유의 자리|판단이 필요한 자리|개입할 자리=판단하는 단계, -의 여정-|-는 여정-|도입 여정|전환 여정|성장 여정|학습 여정|혁신 여정|긴 여정|새로운 여정=과정, 여정을 시작하다|여정이 되다|여정을 함께=무엇을 시작하거나 함께하는지 씁니다., 성장의 궤적|발전의 궤적|변화의 궤적|혁신의 궤적|성장 궤적|발전 궤적|변화 궤적|삶의 궤적|나라의 궤적|기업의 궤적|산업의 궤적=추이 또는 과정, -의 나침반-|나침반 역할|나침반 구실|조직의 북극성|팀의 북극성|북극성 역할=기준, 나침반이 되다|북극성이 되다=기준이 되다, 가장 빠른 길은=가장 빠른 방법은, 생각의 경로|판단의 경로|사고의 경로|사고 경로|판단이 내려지는 경로=판단 과정, 갈림길에 서다|갈림길에 놓이다|진짜 갈림길=무엇을 선택해야 하는지 씁니다., 발목을 잡다|발목이 잡히다=지연시키다 또는 지연되다, 기회의 문|기회의 창|가능성의 문|진입의 문=기회, 문제에 닫히다=문제에 한정되다, 입력 계약|출력 계약|응답 계약|반환 계약=입력 형식 또는 출력 형식, 일상 속으로|삶 속으로=일상에서, 불확실성의 바다|정보의 바다|데이터의 바다|불확실성 항해법=불확실한 상황 또는 많은 정보
figurative-words: -하는 세계에서-|-되는 세계에서-|쓰는 세계에서-|-된 세계에서-|-하는 세계라면-|쓰는 세계라면-|-하는 흐름 속에서-|-되는 흐름 속에서-|-되는 흐름에서-=~하는 상황에서 또는 ~하면서, -에서 갈리-|-에서 갈린-|-에서 갈립-|-에서 갈렸-=~에 따라 달라지다, -을 가르는 것은|-를 가르는 것은=~을 결정하는 것은, 성패를 가르다|승부를 가르다=결정하다, 이 순서로 가다|이 순서대로 가다|이 방식으로 가다|이 방식대로 가다=진행하다, 글의 온도|문장의 온도|보고서의 온도|말의 온도|답변의 온도|문체의 온도|여론의 온도|민심의 온도|부처의 온도=말투 또는 분위기, 현장의 온도를 읽다=분위기를 파악하다, 온기 있는 수치|온기 있는 숫자|온기 있는 데이터=실제 사례를 함께 쓴 수치, 온기를 불어넣다|따뜻한 기술=무엇이 어떻게 도움이 되는지 씁니다., 살아 숨 쉬-|살아 숨쉬-|살아숨쉬-=실제로 쓰이는, 살아 있는 문서|살아있는 문서=계속 갱신하는 문서, 해석의 여백|사유의 여백|생각의 여백|상상의 여백|의미의 여백|정책의 여백|제도의 여백=해석할 여지, 깊은 울림|울림을 주다|울림을 남기다|울림이 있-=무엇이 인상적인지 구체적으로 씁니다., 시대의 숨결|역사의 숨결|삶의 숨결|현장의 숨결|자연의 숨결|글의 숨결|새로운 숨결=분위기 또는 흔적, 공명하다|공명을 만들다=공감하다, -와의 공명-|-과의 공명-=공감
figurative-words: 서늘한 진단|서늘한 경고|서늘한 질문|서늘한 메시지|서늘한 통찰|서늘한 숫자|서늘한 수치|서늘한 현실|묵직한 진단|묵직한 경고|묵직한 질문|묵직한 메시지|줄에 실린 무게|말에 실린 무게|문장에 실린 무게=무엇이 왜 문제인지 씁니다., 진단은|경고는|질문은|메시지는|현실은|수치는|숫자는 ~ 서늘하다|묵직하다|냉정하다|차갑다|차가웠-|아프다-|아픕-|아팠-|무겁다|무거웠-=무엇이 왜 문제인지 씁니다., 숫자가|수치가|말이|문장이 ~ 묵직함=무엇이 중요한지 씁니다., 결을 더하다=특징을 살리다, 결을 달리하다=성격이 다르다, 생각의 결을|생각의 결이|문장의 결을|문장의 결이|감정의 결을|감정의 결이|글의 결을|글의 결이|말의 결을|말의 결이|논의의 결을|논의의 결이|수치의 결을|정책의 결을|데이터의 결을=특징 또는 분위기, 생각의 무늬|사고의 무늬|삶의 무늬|시간의 무늬|데이터의 무늬|논의의 무늬|시대의 무늬|의견의 무늬|엇갈리는 무늬=특징 또는 경향, 일터의 풍경|일터 풍경|업무의 풍경|업무 풍경|산업의 풍경|산업 풍경|시장의 풍경|시장 풍경|개발의 풍경|개발 풍경|채용 풍경|결제 풍경|소비 풍경|교육 풍경|직장 풍경|디지털 풍경=상황 또는 방식, 선택의 무게|숫자의 무게|책임의 무게|말의 무게|결정의 무게|질문의 무게=중요성 또는 영향
figurative-words: 마지막 방어선|최후의 방어선=마지막 확인 단계, 마지막 보루|최후의 보루=마지막 보호 수단, 경제적 해자|기술적 해자|데이터 해자|진짜 해자=경쟁 우위, 해자가 되다|해자를 만들다|해자를 구축하다=경쟁 우위를 확보하다, 신호탄=시작, 포문을 열다|서막을 열다|서막이 오르다=시작하다, 새로운 장을 열다|새 장을 열다|새로운 지평|새 지평=무엇을 처음 했는지 씁니다., 시대가 도래하다|시대의 도래=무엇이 달라졌는지 씁니다., 지형을 바꾸다|지형이 바뀌다|지형을 흔들다|지형이 흔들리다|여론 지형|경쟁 지형|산업 지형|시장 지형|기술 지형|경쟁의 지형도|산업의 지형도|시장의 지형도|판을 바꾸다|판을 흔들다|판도를 바꾸다|판도가 바뀌다=무엇이 어떻게 달라지는지 씁니다., 기술의 약속|혁신의 약속|자동화의 약속|인공지능의 약속|AI의 약속|플랫폼의 약속|기술이 약속한=기대 효과, 걸려 있는 것은|신뢰가 걸려 있-|미래가 걸려 있-|생존이 걸려 있-|판돈=무엇에 영향을 주는지 씁니다., 시장의 역학|권력의 역학|조직의 역학|관계의 역학|경쟁의 역학|시장 역학|권력 역학|경쟁 역학|조직 역학|간 역학=관계 또는 구조, 역학이 바뀌다|역학이 변하다|역학이 달라지다=관계가 달라지다 또는 구조가 달라지다, 성장 서사|성공 서사|브랜드 서사|혁신 서사|위기 서사|-다는 서사-|-라는 서사-=과정 또는 이야기, 서사를 만들다|서사를 쌓다|서사를 완성하다|서사를 부여하다|서사를 직조하다=이야기를 구성하다, 성공의 문법|시장의 문법|플랫폼의 문법|업계의 문법|산업의 문법|콘텐츠의 문법|흥행의 문법=방식 또는 규칙, 문법이 통하다=방식이 통하다, 족쇄=제약
figurative-words: 버팀목이 되다|디딤돌이 되다|밑거름이 되다|마중물이 되다|주춧돌이 되다=도움이 되다 또는 기반이 되다, 버팀목 역할|-의 버팀목-|디딤돌 역할|-의 디딤돌-|밑거름 역할|-의 밑거름-|마중물 역할|-의 마중물-|주춧돌 역할|-의 주춧돌-=기반 또는 도움, 발판이 되다|밑천이 되다=기반이 되다, 디딤돌 삼다|디딤돌로 삼다|밑거름으로 삼다|밑거름 삼다|발판으로 삼다|발판 삼다|밑천으로 삼다|밑천 삼다=기반으로 삼다, 가장 큰 밑천=가장 중요한 기반, 청사진=계획, 적신호가 켜지다|적신호를 보내다=무엇이 위험한지 씁니다., 양날의 검=장점과 단점을 각각 씁니다., 뿌리내리다|뿌리를 내리다=정착하다, 짓누르다=부담을 주다, 움켜쥐다=확보하다, 짊어지다=부담하다, 대가를 치르-|대가를 치러-|대가를 치렀-|대가를 치른-|대가를 치를-|대가를 치릅-=어떤 비용이나 손해가 발생하는지 씁니다., 청구서가 날아오다=비용이 발생하다, 잠식하다=차지하다 또는 감소시키다, 잠식되다=감소하다, 맞물리다=함께 영향을 주다, 맞닿다=관련되다, 가닿다|현장에 닿다|독자에게 닿다|사용자에게 닿다|이용자에게 닿다|고객에게 닿다|유권자에게 닿다|시민에게 닿다|대중에게 닿다|필요한 곳까지 닿다=전달되다, 어우러지다=함께 쓰이다, 두 바퀴로 굴러가다=두 요소가 함께 필요하다, 성장의 두 바퀴|혁신의 두 바퀴|굴리는 두 바퀴=함께 필요한 두 요소, 떠받치다|주장을 받치다|논리를 받치다|결론을 받치다|성장을 받치다|가설을 받치다|판단을 받치다|가격을 받치다|제도가 받쳐 주다|수요가 받쳐 주다=뒷받침하다, 서비스를 지탱하다|조직을 지탱하다|회사를 지탱하다|전체를 지탱하다=운영하다 또는 유지하다
figurative-words: 짚고 넘어가다|짚고 가다|짚고 싶다|짚어 보다|짚어보다|짚어 두다|짚어두다|되짚다=확인하다 또는 설명하다, 눈여겨볼 대목|주목할 대목|인상적인 대목|흥미로운 대목|이 대목에서|이 대목은|-는 대목입-|-는 대목이다|-은 대목입-|-은 대목이다=부분, 노릇을 하다|노릇을 톡톡히 하다=역할을 하다, 품이 들다=작업 시간이 걸리다, 품이 많이 들다=작업 시간이 많이 걸리다, 품이 적게 들다|품이 덜 들다=작업 시간이 적게 걸리다, 품을 덜다|품을 줄이다|품을 없애다=작업 시간을 단축하다, 기준이 서다|계획이 서다|원칙이 서다|판단이 서다=정해지다, 제약이 붙다=제약이 있다, 질문은 남다|의문은 남다|의문이 남다=무엇을 확인하지 못했는지 씁니다., 성과가 따라오다|결과가 따라오다|신뢰가 따라오다=얻다, 속도가 따라오다|성능이 따라오다=속도나 성능이 충분한지 부족한지 씁니다., 논리는|주장은|설명은|결론은|가설은|통념은|가정은|논리가|주장이|설명이|결론이|가설이|통념이|가정이 ~ 버티다|살아남다=성립하다, 깊이 파고들다|깊이 파고 들다|깊게 파고들다|뿌리를 파고들다|깊이 탐구하다|깊이 있게 탐구하다=자세히 분석하다, 데이터가|수치가|숫자가|지표가|기록이|통계가|로그가|log가 ~ 말해 준다|말해 줍-|말해 주고 있-|말해준다|말해줍-|말해주고 있-=`~에서 확인할 수 있습니다`로 씁니다., 화두를 던지다|메시지를 던지다|의문을 던지다=질문하다 또는 전달하다, 단순함이|복잡함이|정교함이|단순한 쪽이 ~ 이기다=어느 방식이 왜 유리한지 씁니다., 겹쳐 보다|겹쳐보다=비교하다 또는 함께 분석하다, 선언처럼 들리다|선언처럼 읽히다|선언처럼 울리다=어떤 문장인지 구체적으로 씁니다.
figurative-words: 촘촘한 분석|촘촘한 논리|촘촘한 구성|촘촘한 설계|촘촘한 검증|날카로운 분석|날카로운 통찰|날카로운 논리|탄탄한 논리|탄탄한 구성|탄탄한 분석|단단한 답|단단한 해답|단단한 결론|단단한 근거|단단한 논리|단단한 신뢰|단단하게 뒷받침=어떤 점이 좋은지 구체적으로 씁니다., 풍성한 분석|풍성한 결과|풍성한 논의|풍부한 시사점|밀도 높은 연결|밀도 있는 연결|밀도 높은 대화|밀도 높은 논의|밀도 높은 토론|밀도 높은 분석|밀도 있게=내용이 얼마나 자세한지 씁니다., 곱씹다=다시 검토하다, 시선을 붙잡다|시선을 붙들다=관심을 얻다, 붙들어 온 주제|붙들고 있는 질문=계속 다룬 주제, 잠재력의 잠금|가능성의 잠금|역량의 잠금=무엇을 할 수 있게 되는지 씁니다., 길어 올리다|길어올리다=찾다 또는 정리하다, 품고 있는 질문|품은 질문=질문, 기억이 포개지다|마음이 포개지다|생각이 포개지다=비슷하다, 부담이 얹히다|책임이 얹히다|비용이 얹히다=추가되다, 모델에 얹다|시스템에 얹다=추가하다, 얇은 합의|얇은 근거|얇은 논리=부족한 합의 또는 부족한 근거, 호기심이|궁금증이|열정이|호기심을|열정을 ~ 발현되다|발현하다|발현시키다=궁금해하다 또는 드러내다
figurative-words: 신호로 읽히다|의미로 읽히다|뜻으로 읽히다|의도로 읽히다|메시지로 읽히다|것으로 읽히다|변화로 읽히다=해석되다, 서비스가|조직이|사업이|회사가|팀이|시스템이|프로젝트가|업무가 ~ 굴러가다=운영되다 또는 진행되다, 데이터로 굴러가다=데이터에 따라 운영되다, 사업을 굴리다|사업을 함께 굴리다=운영하다, 직관에 기대다|경험에 기대다|감에 기대다|추측에 기대다|가정에 기대다|기억에 기대다|운에 기대다|선의에 기대다|통계에 기대다|관행에 기대다=의존하다, 지표가|수치가|점수가|응답 시간이|처리량이 ~ 흔들리다=변동하다, 지표의 흔들림|수치의 흔들림|성능의 흔들림=변동, 지연의 주범|실패의 주범|문제의 주범|오류의 주범|장애의 주범|저하의 주범|증가의 주범|낭비의 주범=원인, 차이를 선명하게|한계를 선명하게|기준을 선명하게|방향을 선명하게|문제를 선명하게|이유를 선명하게|의미를 선명하게|차이를 또렷하게|한계를 또렷하게|기준을 또렷하게|방향을 또렷하게|문제를 또렷하게|이유를 또렷하게|의미를 또렷하게|차이가 또렷이|방향이 또렷이|의미가 또렷이=분명하게, 차이가 선명하다|한계가 선명하다|방향이 선명하다|기준이 선명하다|차이가 또렷하다|한계가 또렷하다|방향이 또렷하다|기준이 또렷하다=분명하다, 성능이|능력이|정확도가 ~ 튀다=두드러지다, 오류율이|지연 시간이|응답 시간이|사용률이|사용량이|요청 수가|트래픽이|비용이 ~ 튀다=급증하다
cliches: 궁극적으로|본질적으로|그야말로|가히|비로소=, 궁극적인=최종, 여실히|극명하게|단적으로=분명히, 흥미롭게도|놀랍게도|중요하게도=, 요컨대|다시 말해|다시 말하면|바꿔 말하면|쉽게 말해|쉽게 말하면|^한마디로=앞의 설명을 반복한 문장이면 문장째 삭제하고 아니면 `즉`으로 씁니다., ^결론적으로|^요약하면|^요약하자면|^종합하면|^종합하자면|^정리하면|^정리하자면=앞의 내용을 반복한 문장이면 문장째 삭제합니다., 이유는 단순하다|이유는 간단하다|답은 단순하다|답은 간단하다|해답은 단순하다|해답은 간단하다=이유나 답을 바로 씁니다., 질문은 하나로 모이다|질문은 하나로 귀결되다=질문을 바로 씁니다., 평가는 냉혹하다|현실은 냉혹하다|시장은 냉혹하다=무엇이 어려운지 구체적으로 씁니다., 무엇보다 인상적인|가장 인상적인|특히 인상적인=인상적이라고 판단한 근거를 씁니다., 솔직하게 말하자면|솔직히 말하자면|솔직하게 말하면|솔직히 말하면|솔직하게 말씀드리면|솔직히 말씀드리면|솔직히 말해|강하게 말할게|강하게 말하자면|단도직입적으로|하나만 짚고 가자|선을 긋고 가자=, 찬찬히|가만히|천천히 ~ 들여다보다|돌아보다|곱씹다=무엇을 확인했는지 씁니다.
cliches: 핵심은|요점은|포인트는 ~ -입니다|-이다=`핵심은`이나 `요점은` 같은 말을 빼고 내용을 바로 씁니다., 핵심은 다음과 같-=내용을 바로 씁니다., 핵심은|의의는|관건은|강점은|차별점은 ~ 점에 있-|데 있-=`~합니다`처럼 서술어로 바로 씁니다., 중요한 것은|중요한 건|지금 필요한 것은|정말 필요한 것은|진짜 필요한 것은 ~ -입니다|-이다|중요하다=무엇을 왜 해야 하는지 바로 씁니다., 이는 ~ 의미하다|뜻하다|시사하다=`~입니다`로 쓰거나 앞 문장과 합칩니다., 이것이|이게|그것이 ~ 이유입니다|이유이다=앞 문장과 `그래서`로 잇습니다., 어쩌면 ~ 것입니다|것이다|-지도 모르-|-지도 모릅-|-지도 모른-=추정이면 근거를 쓰고 `~일 수 있습니다`로 씁니다., 이제|이제는|이제야말로|지금이|지금이야말로 ~ 때입니다|때이다|때다|시점입니다|시점이다=누가 무엇을 해야 하는지 씁니다., 단순한|단순히 ~ -을 넘어-|-를 넘어-=실제로 하는 일을 바로 씁니다., 크게 ~ 나눌 수 있-|나뉘다|구분할 수 있-|구분되다=몇 가지인지 쓰고 바로 나열합니다., 이 섹션에서는|이번 섹션에서는|이 글에서는|이번 글에서는|이 장에서는 ~ 알아보다|살펴보다|탐구하다=본문을 바로 씁니다.
cliches: 이는|이것은|사례는|결과는|사고는|사건은|수치는|데이터는|지표는|통계는|현상은|변화는 ~ 중요성을 강조하다|필요성을 강조하다|중요성을 보여 주다|중요성을 보여주다|필요성을 보여 주다|필요성을 보여주다|중요성을 시사하다|필요성을 시사하다|일깨우다|중요성을 부각하다|중요성을 부각시키다|가치를 부각하다|가치를 부각시키다=무엇을 알 수 있는지 씁니다., 이 수치는|이 사건은|이 결과는|이 사례는|이 변화는 ~ -는지를 보여 주-|-는지를 보여 준-|-는지를 보여 줍-|-는지를 보여주-|-는지를 보여준-|-는지를 보여줍-=알 수 있는 내용을 바로 씁니다., ^동시에 ~ 위험도|한계도|과제도|비용도|부담도|우려도|문제도|규제도=앞 문장과 어떤 관계인지 밝혀 `다만`이나 `그래서`로 잇습니다., 매우 중요하다|대단히 중요하다|정말 중요하다|굉장히 중요하다=중요하다고 판단한 근거를 씁니다. 근거를 이미 적었으면 수정하지 않습니다., 시사하는 바가 크다|시사하는 바가 적지 않-|시사점을 던지다=무엇을 알 수 있는지 씁니다., 주목할 만하다|주목할 만한|주목할 점은|눈여겨볼 점은|주목해야 할 점은|흥미로운 점은|놀라운 점은=주목할 내용을 바로 씁니다., 간과할 수 없-|간과해서는 안 되-|간과해서는 안 됩-|무시할 수 없는 수준|무시할 수 없는 영향|무시할 수 없는 부분=영향이 얼마나 큰지 씁니다., 방점을 찍다|방점이 찍히다|방점을 두다=강조하다 또는 중점을 두다, 의미심장하다|의미심장한=무엇을 뜻하는지 씁니다., 반드시 기억해야-|꼭 기억해야-|기억해야 할 점은|기억해 둘 점은=해야 하는 일을 바로 씁니다., 혁신적인|혁신적으로|혁명적인|혁명적으로|혁명적이-|획기적인|획기적으로|전례 없는|유례없는|압도적인|압도적으로|막강한|폭발적인|폭발적으로|파격적인|대대적인|괄목할 만한=얼마나 달라졌는지 수치나 사실로 씁니다.
cliches: 다음과 같은 특징을 가지-|다음과 같은 특징이 있-|다음과 같이 요약할 수 있-|다음과 같이 정리할 수 있-|다음과 같이 요약됩-=`특징은 다음과 같습니다`처럼 짧게 쓰거나 바로 나열합니다., 과제도 남아 있-|한계도 분명하다|아쉬운 점도 있-|숙제도 남아 있-=어떤 한계인지 바로 씁니다., 일환으로=~하려고 또는 ~의 하나로, 양상을 보이다|양상을 띠다=`증가하고 있습니다`처럼 무엇이 어떻게 달라지는지 씁니다., 면모=특징, 가시화되다=드러나다, -로 기능하-|-로 기능한-|-로 기능합-|-로 기능할-|-로 기능했-=~로 쓰이다 또는 ~ 역할을 하다, 직결되다=직접 영향을 주다, 사례로 꼽히다|성과로 꼽히다|사례로 평가되다|성과로 평가되다|사례로 평가받다|성과로 평가받다|-다고 평가되-|-다고 평가된-|-다고 평가됩-|-다고 평가받-|-라고 평가받-=누가 그렇게 평가했는지 씁니다., -다는 분석입-|-라는 분석입-|-다는 평가입-|-라는 평가입-|-다는 관측입-|-다는 분석이다|-다는 평가다|-다는 평가이다|-다는 관측이다=누가 분석하거나 평가했는지 출처를 씁니다. 출처를 이미 적었으면 수정하지 않습니다., 변화가 필요하다|혁신이 필요하다|노력이 필요하다|고민이 필요하다=누가 무엇을 해야 하는지 씁니다.
cliches: -다는 점은 분명하다-|-다는 점은 분명합-|-다는 점은 명확하다-|-다는 점은 명확합-|-다는 것은 분명하다-|-다는 것은 분명합-|-다는 것은 명확하다-|-다는 것은 명확합-|-다는 사실은 분명하다-|-다는 사실은 분명합-|답은 분명하다-|답은 분명합-|답은 명확하다-|답은 명확합-|결론은 분명하다-|결론은 분명합-|결론은 명확하다-|결론은 명확합-|이유는 분명하다-|이유는 분명합-|가치는 분명하다-|가치는 분명합-=분명하다거나 명확하다는 말을 빼고 내용을 바로 씁니다., 이 관점에서 보면|이러한 관점에서|이런 관점에서|-적인 측면에서-|-적 측면에서-|-적인 관점에서-|-적 관점에서-=`비용이 낮습니다`처럼 무엇이 어떤지 바로 씁니다., 보는 게 맞습-|보는 게 맞다-|보는 것이 맞습-|보는 것이 맞다-|보는 편이 맞습-|보는 편이 맞다-|상당히 맞는|상당히 맞습-|꽤 맞는|꽤 맞습-=`~입니다`로 단정하거나 확인하지 못한 부분을 씁니다., 주장이|주장은|논리가|논리는|결론이 ~ 강해지다|약해지다|단단해지다=근거가 어떻게 달라졌는지 씁니다., 주장은|해석은|결론은|입장은 ~ 방어 가능하-|방어 가능합-|방어할 수 있-=근거가 충분한지 씁니다., 중요하고 핵심적인|새롭고 혁신적인|지속적이고 꾸준한|명확하고 분명한|역할과 기능|의미와 가치=뜻이 겹치는 말은 하나만 씁니다., 역량을 함양하다|귀사에 기여하다|귀사의 발전에 기여하다=어떤 일을 할 수 있는지 구체적으로 씁니다., 깊이 체감하다|깊이 공감하다|깊이 깨닫-=무엇을 알게 되었는지 씁니다.
native-verb-subjects: 비용, 요금, 과금, 금액, 오류, 에러, 장애, 문제, 지연, 사고, 충돌, 손실, 예외, 실패, 경고, 버그
native-verbs: @subject:나는-|나고|나고서|나며|나면|나면서|나서|나도|나도록|나지|나지만|나지요|나지는|나지도|나게-|나기-|나니-|나던-|나든-|나자|나자마자|나다|나므로|나요|나죠|나네|난|날|나곤|나다가|났-|납니-|난다-|나겠-|나려-|나더-|날지-|날까-=일어난다는 뜻이면 `발생하다`로 수정합니다.
native-verbs: @subject:생기-|생겨-|생긴-|생길-|생깁-|생겼-=일어난다는 뜻이면 `발생하다`로 수정합니다.
native-verbs: 견주고-|견주며-|견주면-|견주지-|견주기-|견주자-|견주니-|견주던-|견주도록|견주려-|견주어-|견주었-|견주겠-|견주다-|견주게-|견주곤|견주시-|견줘-|견준-|견줄-|견줍-|견줬-=`비교하다`로 수정합니다.
native-verbs: 나빠지-|나빠져-|나빠진-|나빠질-|나빠짐-|나빠집-|나빠졌-=무엇이 어떻게 달라졌는지 밝혀 씁니다. 품질이나 성능은 `저하되다`로 쓰고 상황이나 상태는 `악화되다`로 씁니다. 점수나 통과율은 `낮아지다`로 씁니다. 사람의 건강이나 날씨를 말하면 수정하지 않습니다.
native-verbs: 나쁘-|나쁜-|나쁠-|나쁩-|나빠|나빠서-|나빠도-|나빠야-|나빠요-|나빴-=무엇이 어떤 상태인지 밝혀 `품질이 낮다`나 `잘못된 예`처럼 수정합니다. 해롭다는 뜻이거나 기분이나 날씨를 말하면 수정하지 않습니다.
native-verbs: 손보다=무엇을 했는지에 맞게 `수정하다`나 `개선하다`로 수정합니다. 물건을 수리한다는 뜻이면 수정하지 않습니다., 셈하다=계산하다, 들여다보다=내용을 살핀다는 뜻이면 `확인하다`나 `분석하다`로 수정합니다. 안을 본다는 뜻이면 수정하지 않습니다., 여쭤보다|여쭈다=문의하다, 먹히다=`방법이 통하다`나 `설정이 적용되다`처럼 수정합니다. 잡아먹힌다는 뜻이면 수정하지 않습니다.
native-verb-noun-forms: 날
native-verb-bound-nouns: 수, 수가, 수도, 수는, 수만, 수밖에, 때, 때가, 때는, 때도, 때만, 때마다, 때까지, 때에, 때에는, 때에도, 때면, 것-, 거, 거라, 거라고, 거라는, 거라면, 거고, 거면, 거지만, 겁니다, 겁니까, 경우-, 가능성-, 뻔-, 만큼-, 듯-, 우려-, 위험-, 확률-, 염려-, 여지-, 리, 리가, 리는, 리도, 리라, 줄, 줄은, 줄을, 줄도, 줄로, 테고, 테니, 테니까, 테지만, 텐데, 법, 법한, 법도, 법합니다, 법하다
reason-endings: 때문입니다, 때문이다, 때문이에요, 때문이죠
result-adverbs: 그래서
required-spelling: 스크린숏=스크린샷
work-expressions: 그 밖에=그 외에, 그 밖의=그 외, 고치다=수정하다, 고쳐지다=수정되다, 바꾸다=변경하다, 바뀌다=변경되다, 지우다=삭제하다, 지워지다=삭제되다
work-expressions: 셈하다=계산하다, 되풀이=반복, 까닭=이유, 보탬=도움, 도해=그림, 도해하다=그림으로 설명하다, 도해되다=그림으로 설명되다, 잣대=기준, 값어치=가치, 물음=질문, 다음 걸음=다음 단계, 궁극적인=최종, 여실히=분명히, 극명하게=분명하게, 되짚다=다시 확인하다, 곱씹다=다시 검토하다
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
work-expression-contexts: 뜻|의미|의도|취지|핵심|요점|요지|결론|주장|주어|목적어|주체|대상|범위|기준|조건|근거|출처|이유|원인|목적|목표|방향|역할|책임|소재|관계|차이|구분|구별|경계|순서|시점|절차|단계|상태|설명|표현|문장|문구|용어|내용|정의|지시|지시어|요청|요구|질문|맥락|가리키는 것|가리키는 말|뜻하는 것|뜻하는 말|-는지|-은지|-인지|-한지|-된지|-할지|-될지|-을지|-일지>이 흐리다|흐릿하다=불명확하다(형용사), 뜻|의미|의도|취지|핵심|요점|요지|결론|주장|주어|목적어|주체|대상|범위|기준|조건|근거|출처|이유|원인|목적|목표|방향|역할|책임|소재|관계|차이|구분|구별|경계|순서|시점|절차|단계|상태|설명|표현|문장|문구|용어|내용|정의|지시|지시어|요청|요구|질문|맥락|가리키는 것|가리키는 말|뜻하는 것|뜻하는 말|-는지|-은지|-인지|-한지|-된지|-할지|-될지|-을지|-일지>이 흐려지다|흐릿해지다=불명확해지다
work-expression-contexts: 뜻을|의미를|의도를|취지를|핵심을|요점을|요지를|결론을|주어를|목적어를|주체를|대상을|범위를|기준을|조건을|근거를|출처를|이유를|원인을|목적을|목표를|역할을|책임을|소재를|관계를|차이를|구분을|구별을|경계를|설명을|표현을|문장을|문구를|용어를|내용을|정의를|지시를|맥락을>흐리게=불명확하게, 뜻|의미|의도|취지|핵심|요점|요지|결론|주어|목적어|주체|대상|범위|기준|조건|근거|출처|이유|원인|목적|목표|역할|책임|소재|관계|차이|구분|구별|경계|설명|표현|문장|문구|용어|내용|정의|지시|맥락>을 흐리다=불명확하게 하다, 흐린|흐릿한<지시|기준|조건|규정|규칙|방침|문장|표현|설명|서술|문구|용어|정의|답|답변|질문|요청|요구|의미|뜻|의도|목적|목표|범위|대상|근거|이유|책임|역할|구분|경계|관계|계획|말=불명확한
work-expression-contexts: 오류|에러|error|문제|문제점|이슈|issue|장애|버그|bug|결함|취약점|위험|리스크|오타|오탈자|누락|실수|피해|지연|경고|warning|충돌|conflict|중복|불일치|실패|실패한 *|실패하는 *|실패하던 *|깨진 *|깨지는 *|잘못된 *|틀린 *|어긋난 *|누락된 *|손상된 *|재현되지 않는 *|동작하지 않는 *|짐|옷|신발|물건|가방|상자|박스|의자|책상|쓰레기|차량|자재|집기|사람>을 그대로 두다|그대로 놔두다|그대로 놓아두다|그대로 남겨 두다|그대로 남겨두다=, 있는|없는|하는|되는|쓰는|보는|나오는|받은|적은|들은|읽은|맡은|찾은|넣은|남은|고른|얻은|찍은|놓은>그대로 두다|그대로 놔두다|그대로 놓아두다|그대로 남겨 두다|그대로 남겨두다=
work-expression-contexts: ^|-은|-는|-을|-를|-도|-만|-면|-므로|-대로|-까지|-에서|-아서|-어서|-해서|-여서|-셔서|-져서|-려서|-와서|-워서|-라서|-돼서|-래서|-않고|-하고|-되고|-려고|-있고|-없고|-히고|-다고 보고|-라고 보고|-로 보고|-라|-해|-아|-있어|-없어|-되어|-이어|-아니어|-하여|-지만|-는데|없이|이렇게|모두|전부|우선|일단|계속|당분간|내내|아직>그대로 두다|그대로 놔두다|그대로 놓아두다|그대로 남겨 두다|그대로 남겨두다=유지하다
work-expression-contexts: 지켜보는<중|것|걸|게 좋|게 낫|게 맞|게 안전|편|동안|일을|일이|일은|일도|대신|시간|기간|방법|방식|쪽|도중|이유|정도|역할|담당자=, *>을 지켜보는=, ^|지금|지금은|지금도|현재|현재는|현재도|계속|계속해서|오늘|이번 주|이번 주에|아직|여전히|직접|따로|별도로|함께|같이|상시|주로|제가|저희가|우리가|팀이|팀에서|담당자가|당직자가|운영팀이|운영팀에서|개발팀이|개발팀에서>지켜보는=모니터링 중인
work-expression-contexts: @latin|@latin 결과|@latin 상태|배포|빌드|검사|테스트|실행|작업|로그|지표|메트릭|수치|경보|알림|오류|에러|장애|지연|서버|서비스|프로세스|트래픽|요청|응답|응답 시간|사용량|사용률|오류율|에러율|실패율|성공률|처리량|처리 시간|대기열|메모리|디스크|비용|요금|이슈|시스템|데이터베이스|대시보드|성능|안정성|재발|발생|상태|진행|진행 상황|이 과정|그 결과|각 결과|검사 결과|실행 결과|처리 결과>을 지켜보다=모니터링하다, 회신|답장|여부>을 지켜보다=확인하다, *>을 지켜보다=, -는지|-은지|-한지|-된지>지켜보다=확인하다
work-expression-contexts: ^|지금|지금은|지금도|현재|현재는|현재도|계속|계속해서|오늘|이번 주|이번 주에|아직|여전히|직접|따로|별도로|함께|같이|상시|주로|제가|저희가|우리가|팀이|팀에서|담당자가|당직자가|운영팀이|운영팀에서|개발팀이|개발팀에서|지속적으로|꾸준히|주기적으로|실시간으로|자동으로|밤새|당분간|끝까지|-때까지|background에서|background로|이 서버에서|이 server에서|#분 동안|#시간 동안|#일 동안|#주 동안|하루 동안|이틀 동안|사흘 동안|며칠 동안|일주일 동안|주말 동안|#분 더|#시간 더|#일 더|하루 더|이틀 더|사흘 더|며칠 더|일주일 더>지켜보다=모니터링하다
work-expression-contexts: 문구|문장|문서|문안|본문|원고|초안|제목|내용|표현|설명|설명문|안내문|공지|공지문|메시지|주석|보고서|제안서|기획서|계약서|계획서|양식|서식|자료|파일|목록|코드|code|로직|logic|함수|script|query|test|설정|설정값|기능|화면|디자인|레이아웃|layout|페이지|메뉴|버튼|문항|규칙|규정|지침|정책|기준|조건|절차|구조|일정|계획|template|prompt|workflow|README>을 손보다=수정하다
work-expression-contexts: 창|창문|현미경|망원경|거울|구멍|틈|우물|얼굴|마음|속|안|내면|세포>을 들여다보다=, 깊이 들여다보다|깊게 들여다보다|깊숙이 들여다보다|꼼꼼히 들여다보다=자세히 확인하다, 들여다보다=확인하다, 담당자에게|담당자께|관리자에게|고객센터에|상담원에게|상담사에게|부서에|팀에>여쭤보다|여쭈다=문의하다
work-expression-contexts: 신호로|의미로|뜻으로|의도로|메시지로|것으로|변화로>읽히다=해석되다, 서비스|조직|사업|회사|팀|제도|시스템>이 굴러가다=운영되다, 프로젝트|업무|일정|작업>이 굴러가다=진행되다, 직관에|경험에|감에|추측에|가정에|기억에|운에|선의에|통계에|관행에>기대다=의존하다, 주장|논리|결론|성장|실적|가설|판단>을 받치다|떠받치다=뒷받침하다, 지표|수치|점수|응답 시간|처리량>이 흔들리다=변동하다, 지연의|실패의|문제의|오류의|장애의|저하의|증가의|낭비의>주범=원인, 이 순서로|이 순서대로|이 방식으로|이 방식대로>가다=진행하다, 하나로 묶다=하나로 통합하다, 사용자|고객|이용자|회원|가입자|방문자>을 데려오다=유치하다
work-expression-contexts: 차이를|한계를|기준을|방향을|문제를|이유를|의미를>선명하게|또렷하게=분명하게, 차이|한계|방향|기준>이 선명하다|또렷하다=분명하다(형용사), 차이|한계|방향|기준>이 선명해지다|또렷해지다=분명해지다, 성능|능력|정확도>이 튀다=두드러지다, 오류율|에러율|지연 시간|응답 시간|사용률|사용량|요청 수|트래픽|비용>이 크게 튀다=크게 증가하다, 오류율|에러율|지연 시간|응답 시간|사용률|사용량|요청 수|트래픽|비용>이 튀다=급증하다, 코드|기능|절차|단계|설정|의존성|로직|조건|문구|문장|표현|부분|항목>을 걷어내다=삭제하다, 책임|비용|위험>을 짊어지다=부담하다, 의견|목소리|가치|철학|경험>을 녹여 내다|녹여내다|녹이다=반영하다, 파일|directory|log|table|index|container|image|record>이 만들어지다=생성되다
work-expression-exempt: 지켜보는 가운데, 지켜보는 눈, 지켜보는 사람, 지켜보는 이들, 그대로 둘 다, 그대로 둘 모두, 그대로 둘 중
work-expression-exempt: 고쳐 읽, 고쳐 적, 바꿔 넣, 바꿔 적, 고쳐 쓰, 고쳐 쓴, 고쳐 쓸, 고쳐 써, 고쳐 썼, 고쳐 씁, 고쳐 앉, 새로 고, 바꿔 말, 바꿔서 말, 바꾸어 말, 바꿔 쓰, 바꿔 쓴, 바꿔 쓸, 바꿔 써, 바꿔 썼, 바꿔 씁, 바꾸어 쓰, 바꾸어 쓸, 바꿔 생각, 바꿔 놓, 바꿔 끼, 바꿔 입, 바꿔 타, 바꿔 탄, 바꿔 탔, 줄 바, 줄을 바, 줄이 바, 서로 바, 화면 지, 화면을 지, 에 지, 에게 지, ^지우는, 막다른, 막나가, 막되먹, 막돼먹, 막을 내, 막을 올, 막을 열, 막을 걷, 늘어놓, 늘어놨, 늘어서 있, 줄어든 말, 줄어든 꼴, 줄어든 형태, 줄어든 표현, 줄어든 모음
business-terms: 배상할 돈|물어줄 돈=손해배상금, 물어낼 돈=손해배상금 또는 위약금, 낼 돈|내야 할 돈=납부할 금액 또는 미지급금, 받을 돈=미수금 또는 수령할 금액, 못 받은 돈=미수금, 외상값=미수금 또는 외상매출금 또는 외상매입금, 남은 돈=잔액, 빌린 돈=차입금, 맡긴 돈=예치금 또는 보증금, 돌려받을 돈=환급금 또는 반환받을 금액, 돈이|돈을|돈은|돈도|돈만|돈으로=금액 또는 비용 또는 자금
business-terms: 물어주고-|물어주며-|물어주면-|물어주지-|물어주기-|물어주는-|물어주어-|물어주었-|물어줘-|물어준-|물어줄-|물어줬-|물어줍-|물어내-|물어낸-|물어낼-|물어냈-|물어냅-=배상하다 또는 지급하다, 맡긴 업무=위탁한 업무 또는 배정한 업무, 맡긴 정보|맡긴 개인정보=위탁한 개인정보, 맡긴 데이터=위탁한 데이터, 맡긴 회사=위탁사 또는 수탁사, 맡은 회사|맡은 업체=수탁사 또는 담당 업체, 사람을 뽑-|직원을 뽑-|인원을 뽑-=채용하다 또는 선정하다, -는 편이 좋-|-는 편이 낫-|-는 편이 나은-|-는 편이 나을-|-는 편이 나아-|-는 쪽이 좋-|-는 쪽이 낫-|-는 쪽이 나은-|-는 쪽이 나을-|-는 쪽이 나아-=~할 것을 권장합니다
work-expression-exempt: 병, 질병, 고장, 버릇, 습관, 자세, 태도, 성격, 체질, 표정, 목소리, 모습, 생각, 마음, 기분, 관점, 인식, 분위기, 상황, 세상, 인생, 삶, 사람, 말, 입장, 날씨, 계절, 시대, 날짜, 연도, 학기, 학년, 해, 달, 날, 밤낮, 신호, 신호등, 자리, 옷, 신발
work-expression-exempt: 책임, 부담, 의무, 짐, 기억, 의심, 느낌, 인상, 흔적, 낙서, 글씨, 화장, 얼룩, 어깨, 뜻, 의미, 어감, 시제, 맥락
work-expression-exempt: 기계, 장비, 부품, 배터리, 전구, 시계, 프린터, 복사기, 에어컨, 냉장고, 세탁기, 노트북, 휴대폰, 엘리베이터, 보일러, 배관, 지붕, 건물, 집, 차, 자동차
work-expression-contexts: 머리|머리카락|끈|케이블|전선|짐|상자|종이|서류|파일|책>을 하나로 묶다=, 길|걸음|발자국>을 되짚다=, 음식|밥|고기|껌>을 곱씹다=
work-expression-exempt: 까닭에, 이중 잣대, 물음표, 책임을 물음, 죄를 물음, 보탬으로, 값어치를 하, 값어치를 한, 값어치를 할, 값어치를 합, 값어치를 해, 값어치를 했, 값어치를 톡톡히, 가장 궁극적인, 궁극적인 것, 다음 걸음을 옮, 다음 걸음을 내디, 다음 걸음을 떼, 지형, 판도, 판
past-tense-forms: 했=하였, 됐=되었, 감사했=, 죄송했=, 야 했=, 야만 했=
known-typos: 됬=됐, 어떻해=어떡해, 할께=할게, 갈께=갈게, 있읍니다=있습니다, 없슴=없음, 알겠슴=알겠음, 바꼈=바뀌었, 바뀜었=바뀌었
calques: 비멱등=멱등하지 않은, 미추적=추적하지 않는, 반랙=half-rack, 전랙=full-rack, 응답 모양=응답 형식, 바깥 접속=외부 접속, 묶음 commit=여러 변경을 합친 commit, 경보 묶음=alert들
needs-gloss:
negation-prefixes: 비, 논, 무, 미, 반
max-bound-english-per-sentence: 0
max-repeated-english-gloss: 1
max-bold-per-unit: 3
max-repeats-per-unit: -에 대해-|-에 대하여-=2, -을 통해-|-를 통해-|-을 통하여-|-를 통하여-=2, -라는 점에서|-다는 점에서=2, -와 관련-|-과 관련-=2, -에 기반-|-을 바탕으로|-를 바탕으로=2, -을 위해-|-를 위해-|-을 위한|-를 위한=2, -되고 있-|-지고 있-=2, 더 이상=1, 결국=1, 이를 통해=1, -로 이어지-|-로 이어진-|-로 이어집-|-로 이어질-|-로 이어져-|-로 이어졌-=1, 다양한=2, 이처럼|이러한|_해당=2, -다는 것입-|-라는 것입-|-다는 뜻입-|-라는 뜻입-|-다는 의미입-|-라는 의미입-=1, 셈입니다|셈이다=1, 또한|아울러|나아가|게다가|더욱이|동시에=2, 하지만|그러나=2, 매우|정말|대단히|극히=2, 능력=2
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
