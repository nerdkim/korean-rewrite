#!/usr/bin/env node
/* 명령줄에서 한국어 문체 검사기를 실행하는 script입니다. */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { isEntryPoint, nestedProject, projectRoot, rulesDocLabel, rulesDocPath, toolRoot } from './lib/paths.mjs';
import { loadRules, projectRulesResolver, withRegister } from './lib/rules.mjs';
import { autoReplace, checkFile, checkText, formatViolations, listCheckableFiles, blockingViolations } from './lib/check.mjs';
import { usesNominalEnding } from './lib/commit.mjs';
import { changeLabel } from './lib/replace.mjs';
import { targetForPath, TARGETS, toProjectRelative } from './lib/targets.mjs';
import { writeOut } from './lib/output.mjs';

/* 프로젝트 root directory입니다. */
export const PROJECT_ROOT = projectRoot();

/* 보고에 쓸 규칙 문서 이름입니다. */
export const RULES_DOC = rulesDocLabel(PROJECT_ROOT);

export function rules() {
  return loadRules(rulesDocPath(PROJECT_ROOT));
}

/* 글 길이를 늘리려고 끼워 넣는 문단입니다. 밀도 한도에 더하는 여유(`density-margin`)를 확인하는 케이스에서 씁니다. 문장 길이가 모두 비슷하거나 같은 말로 끝난 문장이 네 개 이상 이어지면 다른 규칙에 걸립니다. 그래서 길이가 다른 문장 두 개만 씁니다. */
const FILLER = '\n\n상태를 다시 확인했습니다. 결과가 지난주와 달라졌으므로 같은 조건에서 다시 실행하고 두 결과의 차이를 표로 정리했습니다.';

/* 연결어미 뒤 쉼표가 네 번 나오는 글을 만듭니다. */
const connectiveCommas = (gap) =>
  ['값을 확인했고, 결과를 적었습니다.', 'Deploy를 마쳤고, 보고를 올렸습니다.', 'Log를 읽었고, 원인을 찾았습니다.', '문서를 고쳤고, 검사를 돌렸습니다.']
    .map((sentence) => `${sentence}${FILLER.repeat(gap)}`)
    .join('\n\n');

/* 자체 검사 케이스입니다. */
export const SELF_CHECK_CASES = [

  ['위반이 없는 한국어 답변', '작업을 마쳤습니다. 결과를 정리해 드리겠습니다.', false, 'chat'],
  ['해요체가 섞였다', '확인했어요. 곧 알려 드릴게요.', true, 'chat'],
  ['해요체로 쓴 요청은 위반', '값을 직접 입력해 주세요.', true, 'chat'],
  ['같은 요청을 맞는 말투로 쓰면 통과', '값을 직접 입력해 주시기 바랍니다.', false, 'chat'],
  ['굳어진 인사말은 해요체여도 통과', '안녕하세요. 확인해 보겠습니다.', false, 'chat'],
  /* 명령형과 요청형을 구분하는 두 케이스입니다. */
  ['`주다` 없는 명령형은 위반', '결과를 확인하십시오.', true, 'chat'],
  ['`주다`가 붙은 요청형은 통과', '값을 입력해 주십시오.', false, 'chat'],
  ['`~할 수 있습니다`로 권하는 문장은 통과', '스크린샷을 더 찍으실 수 있습니다.', false, 'chat'],
  ['의문형은 통과', '지금 deploy해 드릴까요?', false, 'chat'],
  ['조건부 요청은 통과', '알려 주시면 반영하겠습니다.', false, 'chat'],
  ['금지된 호칭', '당신이 요청하신 작업입니다.', true, 'chat'],
  ['칭찬으로 여는 문장', '좋은 질문입니다. 원인은 설정 값입니다.', true, 'chat'],
  ['답변 끝에 붙인 인사', '설정을 바꿨습니다. 도움이 되었기를 바랍니다.', true, 'chat'],
  ['조건을 붙인 제안', 'Log를 보내 주시면 원인을 찾아 드리겠습니다.', true, 'chat'],
  ['사용자가 할 일을 알리는 조건문은 통과', '필요하면 다시 실행해 주십시오.', false, 'chat'],
  ['문서 안의 인사는 통과', '이 글이 도움이 되었기를 바랍니다.', false, 'doc'],
  ['문서 안의 명령형은 통과', '작업 전 이 절을 먼저 참조하십시오.', false, 'doc'],
  ['문서 안의 해요체는 위반', '값을 직접 입력해 주세요.', true, 'doc'],
  ['영어로 쓴 답변', 'The refactoring finished and every gate passed on the first run today.', true, 'chat'],
  ['짧은 영어 답변은 통과', 'ok', false, 'chat'],

  /* 금지 문자 케이스입니다. */
  ['가운뎃점으로 묶은 나열은 위반', '분류·secret gate·worker 셋입니다.', true, 'chat'],
  ['조사로 이은 나열은 통과', '분류와 secret gate, worker 셋입니다.', false, 'chat'],
  ['줄표', '이것은 — 저것입니다.', true, 'chat'],
  ['emoji', '완료했습니다 ✅', true, 'chat'],
  /* 검사기는 U+2190부터 U+21FF까지의 화살표를 emoji로 보지 않습니다. ↔는 유니코드에서 수식 기호이면서 그림 문자로도 분류되지만 이 범위에 들어 있어 통과합니다. */
  ['화살표는 emoji가 아니다', '요청 ↔ 응답 관계를 그렸습니다.', false, 'doc'],
  ['Slack shortcode', '완료했습니다 :white_check_mark: 확인 부탁드립니다.', true, 'chat'],
  ['한자', '改名 처리했습니다.', true, 'chat'],
  ['가나', 'テスト 완료했습니다.', true, 'chat'],
  ['백틱 안의 인용은 통과', '`·` 문자를 지웠습니다. 대신 쉼표를 씁니다.', false, 'chat'],

  ['접속부사 뒤에 쉼표를 찍으면 위반', '값을 확인했습니다. 그러나, 원인은 아직 모릅니다.', true, 'doc'],
  ['접속부사 뒤에 쉼표가 없으면 통과', '값을 확인했습니다. 그러나 원인은 아직 모릅니다.', false, 'doc'],
  /* 기본 규칙의 `max-comma-per-sentence`가 2이므로 절을 잇는 쉼표가 둘 이하면 통과하고 셋이면 걸립니다. */
  ['절을 잇는 쉼표 하나는 통과', '오늘 deploy를 마쳤고, 남은 것은 보고 하나입니다.', false, 'doc'],
  [
    '절을 잇는 쉼표 셋은 위반',
    '오늘 배포를 마쳤고, 남은 것은 보고 하나이며, 확인이 필요하고, 일정은 내일입니다.',
    true,
    'doc',
  ],
  ['나열의 쉼표는 통과', '수집 대상은 감사 log, 설정 이력, 보안 알림, 접근 기록 넷입니다.', false, 'doc'],
  /* 같은 어미가 반복되면 나열입니다. */
  ['같은 어미로 절을 나란히 이으면 통과', '상태를 되돌리고, 표시를 찍고, 기록을 남기고, 다음 요청을 기다립니다.', false, 'doc'],
  /* 가장 긴 항목이 네 어절인 나열입니다. */
  [
    '항목이 긴 나열도 통과',
    '잡는 것은 굵기 남용, 같은 용어 반복 설명, 대조 구문 남용, 몰린 영어 낱말입니다.',
    false,
    'doc',
  ],
  /* 가장 긴 항목이 일곱 어절인 나열입니다. */
  [
    '가장 긴 항목이 일곱 어절인 나열도 통과',
    '잡는 것은 굵기를 지나치게 많이 쓴 자리, 같은 용어를 괄호로 두 번 설명한 자리, 대조 구문을 문단마다 켠 자리, 영어 낱말이 몰린 자리 넷입니다.',
    false,
    'doc',
  ],
  [
    '쉼표 앞 구간이 너무 길다',
    '어제 오후에 확인한 배포 기록과 실행 로그와 승인 이력은, 원인을 말해 주지 않았습니다.',
    true,
    'doc',
  ],
  /* 위 케이스와 짝입니다. */
  [
    '쉼표 앞 구간이 길어도 절로 끝나면 `comma-segment-length`가 아니라 `comma-after-connective`가 본다',
    '어제 오후에 확인한 deploy 기록과 log를 모두 다시 읽었지만, 원인은 아직 확정하지 못했습니다.',
    false,
    'doc',
  ],
  ['쉼표 앞 구간이 짧으면 통과', '값을 확인했고, 결과를 적어 두었습니다.', false, 'doc'],
  /* 연결어미와 끝 음절이 같은 명사입니다. */
  ['끝 음절이 연결어미와 같은 명사 나열은 통과', '화면, 측면, 단면, 표면 넷을 비교했습니다.', false, 'doc'],
  /* 백틱 구간을 가리면 접속부사와 쉼표 사이에 공백이 생깁니다. */
  ['백틱 구간을 가린 탓에 접속부사 뒤에 쉼표가 온 것처럼 보여도 통과', '그래서 `가`, `나` 두 낱말을 지웠습니다.', false, 'doc'],

  /* --- 한국어 산문 문장으로 볼 범위 ---  검사기는 `comma-per-sentence`, `comma-segment-length`, `sentence-too-long` 세 규칙을 적용하기 전에 한국어 산문 문장인지부터 따집니다. */
  [
    '영어 문장에는 한국어 쉼표 규칙을 적용하지 않는다',
    'The scheduler stores the rendered plan document in the durable queue, and then waits for approval.',
    false,
    'doc',
  ],
  [
    '개조식 목록 항목은 문장이 아니다',
    '- 승인 대기 queue를 손으로 정리, worker image를 최신으로 상향, 예약 적용 시각을 다시 계산',
    false,
    'doc',
  ],
  [
    '부호만 늘어놓은 줄은 문장이 아니다',
    '============================================================\n3절 요약\n============================================================',
    false,
    'doc',
  ],
  [
    '길게 이어 쓴 문장은 그대로 잡힌다',
    '어제 오후에 확인한 배포 기록과 실행 로그와 승인 이력을 모두 다시 읽었지만 원인을 아직 확정하지 못했고 오늘 다시 같은 자리를 열어 세 가지를 차례로 비교해 보려고 하며 그래도 남는 것이 있으면 어제 손으로 만들어 둔 재현 절차를 처음부터 끝까지 다시 밟아 볼 생각입니다.',
    true,
    'doc',
  ],
  /* 숫자의 천 단위 쉼표와 괄호 안의 쉼표, 따옴표로 옮긴 글을 다루는 케이스입니다. */
  ['숫자의 천 단위 쉼표는 계산에 넣지 않는다', '어제 deploy한 worker image 아홉 개가 쓴 token이 모두 1,624개였습니다.', false, 'doc'],
  [
    '괄호 안의 쉼표는 계산에 넣지 않는다',
    '그 결정을 문서에 적어 두었습니다(삭제를 먼저 차단한 이유, 승인을 두 번 받는 이유, 예약을 다시 세는 이유).',
    false,
    'doc',
  ],
  ['따옴표로 옮겨 적은 남의 말은 통과', '사용자가 "값을 직접 입력해 주세요"라고 하셨습니다.', false, 'chat'],

  /* --- 밀도 한도에 더하는 여유 ---  두 케이스 모두 연결어미 뒤 쉼표가 네 번 나옵니다. */
  ['짧은 글에서는 적은 횟수도 잡는다', connectiveCommas(1), true, 'doc'],
  ['긴 글에서는 똑같이 네 번 나와도 위반으로 보지 않는다', connectiveCommas(6), false, 'doc'],

  /* 대조 구문 밀도를 보는 케이스입니다. `뿐만 아니라`처럼 내용을 덧붙이는 표현은 계산에 넣지 않습니다. */
  [
    '대조 구문이 몰린 글',
    '원인은 코드가 아니라 설정입니다. 고칠 곳은 server가 아니라 client입니다. 필요한 것은 재시작이 아니라 rollback입니다. 문제는 속도가 아니라 정확도입니다.',
    true,
    'doc',
  ],
  [
    '`뿐만 아니라`처럼 덧붙이는 표현은 대조 구문이 아니다',
    'Log뿐만 아니라 지표도 확인했습니다. Server뿐이 아니라 client도 고쳤습니다. 설정뿐만이 아니라 코드도 바꿨습니다. 속도만이 아니라 정확도도 봅니다.',
    false,
    'doc',
  ],

  ['같은 용어를 괄호로 두 번 설명한 글', '요청(request)을 받았습니다. 요청(request)을 다시 적었습니다.', true, 'doc'],
  ['식별자를 담은 괄호는 설명이 아니다', '결과(exit_code)는 1입니다. 결과(exit_code)는 log에도 남습니다.', false, 'doc'],

  ['이중피동 보여집니다', '결과가 화면에 보여집니다.', true, 'doc'],
  ['이중피동 보여진', '화면에 보여진 값을 확인했습니다.', true, 'doc'],
  ['이중피동 적용되어집니다', '설정이 적용되어집니다.', true, 'doc'],
  ['보여 주십시오는 통과', '결과를 보여 주십시오.', false, 'doc'],
  ['되어 있습니다는 통과', '설정이 이미 되어 있습니다.', false, 'doc'],
  ['쓰여 있습니다는 통과', '문서에 쓰여 있습니다.', false, 'doc'],
  ['표준 피동 밝혀졌습니다는 통과', '원인이 밝혀졌습니다.', false, 'doc'],
  /* 이중피동 목록에 나중에 추가한 어간 셋입니다. */
  ['담겨지다', '요청 본문에 사용자 정보가 담겨집니다.', true, 'doc'],
  ['담겨 있습니다는 통과', '요청 본문에 사용자 정보가 담겨 있습니다.', false, 'doc'],
  ['바뀌어지다', '설정 값이 재시작할 때마다 바뀌어집니다.', true, 'doc'],
  ['바뀌었습니다는 통과', '설정 값이 재시작하면서 바뀌었습니다.', false, 'doc'],
  /* `말해지다`는 표준국어대사전 뜻풀이에도 쓰이는 말이므로 이중피동 목록에서 뺐습니다. */
  ['`말해지다`는 통과', '생각이나 이야기 따위가 말해지다.', false, 'doc'],
  ['말해 주십시오는 통과', '어느 자리가 막혔는지 말해 주십시오.', false, 'doc'],
  ['수량 표현 뒤의 들', '여러 파일들을 확인했습니다.', true, 'doc'],
  ['수량 표현만 쓰면 통과', '여러 파일을 확인했습니다.', false, 'doc'],

  /* 동작을 나타내는 명사에 붙은 `~을 통해`는 번역투이고 경로와 매개를 뜻하는 `~을 통해`는 정상 용법입니다. */
  ['동작 명사에 붙은 `을 통해`','cache 초기화 진행을 통해 해결했습니다.', true, 'doc'],
  ['경로를 뜻하는 `을 통해`는 통과', 'VPN을 통해 사내망에 접속합니다.', false, 'doc'],
  ['함에 있어', 'deploy를 검토함에 있어 기준이 필요합니다.', true, 'doc'],
  ['행위자를 붙인 `에 의하여`', '이 값은 scheduler에 의하여 결정됩니다.', true, 'doc'],
  ['근거를 뜻하는 `에 의해`는 통과', '개인정보는 법에 의해 보호받습니다.', false, 'doc'],
  /* `있다`에 `-어서`가 붙은 평범한 한국어입니다. */
  ['`있다`에 `-어서`가 붙은 것은 통과', '그 파일은 목록에 있어서 검사받지 않습니다.', false, 'doc'],
  /* 번역투 목록에서 뺀 항목입니다. */
  ['`에 대해`는 번역투 목록에 없다', 'iam:CreateRole에 대해 implicitDeny를 돌려줍니다.', false, 'doc'],
  ['명사를 수식하는 `에 대한`은 통과', '요청에 대한 응답 형식입니다.', false, 'doc'],
  ['진행 표현 `중이었습니다`는 통과', '35분째 조사 중이었습니다.', false, 'doc'],
  /* 'have + 명사'를 직역한 표현입니다. */
  ['을 가지고 있다', '봇은 stage 환경에 쓰기 권한을 가지고 있습니다.', true, 'doc'],
  ['를 가지고 있다', '그 repository는 tracked 파일만 보는 검사를 가지고 있습니다.', true, 'doc'],
  /* 이 문장의 '가지고'는 뒤에 '있다'가 없고 무엇을 도구로 삼는다는 뜻의 평범한 한국어입니다. */
  ['도구로 쓰는 가지고는 통과', '이 값을 가지고 다음 단계를 계산합니다.', false, 'doc'],
  /* 활용형도 잡는지 확인하는 회귀 케이스입니다. */
  ['에 위치하다의 활용형', '이 값은 서울 region에 위치합니다.', true, 'doc'],
  ['라고 생각되다의 활용형', '그것이 원인이라고 생각됩니다.', true, 'doc'],
  ['하지 않으면 안 되다의 활용형', '지금 반영하지 않으면 안 됩니다.', true, 'doc'],
  ['`위치하다` 대신 `있다`로 쓰면 통과', '이 값은 서울 region에 있습니다.', false, 'doc'],
  /* 모임을 한다는 뜻의 `가지다`는 사전에 오른 정상 용법이지만 `회의를 했습니다`로 짧게 쓸 수 있으므로 경고로 알립니다. */
  ['모임을 한다는 뜻의 `회의를 가지다`', '어제 설계 회의를 가졌습니다.', true, 'doc'],
  ['`간담회를 가지다`', '어제 간담회를 가졌습니다.', true, 'doc'],
  ['회의를 여는 것은 통과', '다음 주에 설계 회의를 열겠습니다.', false, 'doc'],
  ['`관심을 가지다`는 통과', '많은 고객이 새 상품에 관심을 가지고 문의했습니다.', false, 'doc'],
  /* `it is necessary to`를 옮긴 말일 수 있고 `정해야 합니다`로 짧게 쓸 수 있으므로 경고입니다. */
  ['~할 필요가 있다', '배송 기준을 다시 정할 필요가 있습니다.', true, 'doc'],
  ['`필요가 있는지`는 통과', '배송 기준을 다시 정할 필요가 있는지 확인합니다.', false, 'doc'],
  /* `enable`을 직역한 표현입니다. */
  ['가능하게 하다', '이 도구는 대용량 파일의 처리를 가능하게 합니다.', true, 'doc'],
  ['할 수 있다로 쓰면 통과', '이 도구로 대용량 파일을 처리할 수 있습니다.', false, 'doc'],
  /* `allow`와 `ensure`를 직역한 표현입니다. */
  ['것을 허용하다', '이 기능은 사용자가 data를 내보내는 것을 허용합니다.', true, 'doc'],
  ['것을 보장하다', '해당 설정은 모든 요청이 기록되는 것을 보장합니다.', true, 'doc'],
  ['`요청을 허용합니다`처럼 명사를 목적어로 쓴 문장은 통과', '예외 요청이 오면 그 요청을 허용합니다.', false, 'doc'],
  /* 영어 `it`을 옮긴 `그것`은 경고입니다. */
  ['앞의 명사를 가리키는 `그것을`', '예외 요청이 오면 그것을 기록합니다.', true, 'doc'],
  /* `cannot be overemphasized`를 직역한 표현입니다. */
  ['`아무리 강조해도 지나치지 않다`는 위반', 'test coverage의 중요성은 아무리 강조해도 지나치지 않습니다.', true, 'doc'],
  /* 번역투 목록에 넣을지 검토했지만 넣지 않은 표현입니다. */
  ['`중요한 역할을 한다`는 번역투 목록에 없다', '그 사람은 팀에서 중요한 역할을 합니다.', false, 'doc'],
  ['`임에 틀림없다`는 목록에 없다', '기록을 보면 그가 마지막으로 고친 사람임에 틀림없습니다.', false, 'doc'],
  /* `it is possible to`를 직역한 표현입니다. */
  ['것이 가능하다', '설정 파일에서 timeout을 바꾸는 것이 가능합니다.', true, 'doc'],
  /* 번역투 목록에 넣을지 검토했지만 넣지 않은 표현입니다. */
  ['`앞으로의`는 통과', '앞으로의 메시지에만 적용됩니다.', false, 'doc'],
  ['영어 목적어에 붙인 직역 동사', 'Agent를 VPC에 세우거나 내부 LB를 앞단에 둡니다.', true, 'doc'],
  ['영어 목적어에 붙인 직역 동사의 활용형', 'Agent를 VPC에 세웁니다.', true, 'doc'],
  ['계획을 세우다는 통과', '다음 출시 계획을 세웠습니다.', false, 'doc'],
  /* `make a decision`을 직역한 표현입니다. */
  ['결정을 만들다', '우리는 이 문제를 다루기 위한 결정을 만들었습니다.', true, 'doc'],
  ['결정하다로 쓰면 통과', '우리는 이 문제를 어떻게 다룰지 결정했습니다.', false, 'doc'],
  /* `literal-verb-exempt`에 든 낱말이 목적어와 동사 사이에 부사어로 낀 경우입니다. */
  ['목적어와 동사 사이에 예외 낱말이 끼어 있으면 통과', 'VPN을 plan으로 세웠습니다.', false, 'doc'],
  ['가설을 세우다는 통과', '원인을 설명하는 가설을 세웠습니다.', false, 'doc'],
  /* 항목을 새로 넣는 일을 영어 `add`를 옮겨 `더하다`라고 쓴 문장입니다. */
  ['영어 목적어 뒤의 더하다', '이 동작을 확인하는 test를 더하겠습니다.', true, 'doc'],
  ['정해 둔 목적어 뒤의 더하다', '같은 방식으로 확인 항목 두 개를 더합니다.', true, 'doc'],
  ['목적어와 조사 사이에 괄호 설명이 있는 더하다', '사내 위키 저장소(docs/wiki)를 더하면 장애 대응 절차까지 답할 수 있습니다.', true, 'doc'],
  ['수를 합치는 더하다는 통과', '상품 가격에 배송비를 더하면 총액이 됩니다.', false, 'doc'],
  ['숫자 뒤 단위가 목적어인 더하다는 통과', '3주택 이상은 20%p를 더합니다.', false, 'doc'],
  ['`~에 더해`는 통과', '공통 규칙에 더해 호칭 규칙도 검사합니다.', false, 'doc'],
  /* 지표를 구하는 일을 영어 `measure`를 옮겨 `재다`라고 쓴 문장입니다. */
  ['지표 뒤의 재다', 'cache를 켠 효과는 재지 않았습니다.', true, 'doc'],
  ['도구로 재는 시간은 통과', 'Build 시간을 쟀습니다.', false, 'doc'],
  /* 개수를 구하는 일을 영어 `count`를 옮겨 `세다`라고 쓴 문장입니다. 힘이 강하다는 뜻의 `세다`는 잡지 않습니다. */
  ['정해 둔 목적어 뒤의 세다', '오류 답변 수를 셉니다.', true, 'doc'],
  ['목적어 없이 쓴 세다의 관형형', '검사기가 센 값은 12입니다.', true, 'doc'],
  ['힘이 세다는 통과', '힘이 셉니다.', false, 'doc'],
  ['`셀 수 없이`는 통과', '셀 수 없이 많은 요청이 왔습니다.', false, 'doc'],
  /* 영어 `defer`를 옮겨 나중으로 넘기는 일을 `미루다`라고 쓴 문장입니다. 짐작한다는 뜻의 `미루어 보아`는 잡지 않습니다. */
  ['나중으로 넘기는 미루다', 'Load balancer와 DNS record는 계속 미룹니다.', true, 'doc'],
  ['짐작한다는 뜻의 `미루어 보아`는 통과', '이 결과로 미루어 보아 cache가 원인입니다.', false, 'doc'],
  /* 영어 `lane`이나 `track`을 옮겨 병렬로 나눈 작업을 `갈래`라고 부른 문장입니다. 하나에서 갈라져 나간 부분을 뜻하는 `갈래`는 잡지 않습니다. */
  ['병렬로 나눈 작업을 부르는 갈래', '관련 메모를 읽고 갈래 지시문을 씁니다.', true, 'doc'],
  ['갈라져 나간 길을 뜻하는 갈래는 통과', '이 길은 산 아래에서 두 갈래로 나뉩니다.', false, 'doc'],

  ['외래어 표기가 틀렸다', '메세지를 다시 확인했습니다.', true, 'doc'],
  ['옳은 외래어 표기는 통과', '메시지를 다시 확인했습니다.', false, 'doc'],

  /* --- IT 용어 표기 ---  개발자가 읽는 글에서는 IT 용어를 영어 원어로 씁니다. 답변에서는 경고로만 알리고 일반 독자가 읽는 글에는 적용하지 않습니다. */
  ['문서에 쓴 한글 음차', 'commit하기 전에 테스트를 돌렸습니다.', true, 'doc'],
  ['commit 메시지에 쓴 한글 음차', 'fix: 캐시 무효화 순서 수정', true, 'commit'],
  ['답변에 쓴 한글 음차는 경고', '서버를 다시 띄웠습니다.', true, 'chat'],
  ['IT 용어를 영어 원어로 쓰면 통과', 'Commit하기 전에 test를 돌렸습니다.', false, 'doc'],
  ['다른 낱말에 든 음차는 통과', '나머지 파일은 지웠습니다. 머지않아 새 버전이 나옵니다.', false, 'doc'],
  ['다른 말이 이어진 음차는 통과', '캐시백 혜택을 받았습니다. 주간 리포트를 보냈습니다.', false, 'doc'],
  ['예외로 둔 구절은 통과', '푸시 알림을 껐습니다.', false, 'doc'],
  ['숫자 뒤에 붙은 분기는 통과', '1분기 매출을 정리했습니다.', false, 'doc'],
  ['일반 뜻과 겹치는 번역어는 경고', '보도자료를 배포했습니다.', true, 'doc'],
  ['일반 독자용 표시가 있는 문서는 통과', '<!-- korean-style: general-reader -->\n# 점검 안내\n\n서버 점검 동안 로그인할 수 없습니다.', false, 'doc'],
  ['따옴표 안에 옮겨 적은 음차는 통과', '사용자가 "서버 점검"이라고 적었습니다.', false, 'doc'],

  /* --- 첫머리의 영어 낱말과 금액 표기 --- */
  ['문장 첫머리에 소문자로 쓴 영어 낱말', 'bug와 제안은 Issues에 남겨 주십시오. pull request를 환영합니다.', true, 'doc'],
  ['표 칸 첫머리에 소문자로 쓴 영어 낱말', '| 종류 | 하는 일 |\n| --- | --- |\n| subagent | 글을 맡습니다. |', true, 'doc'],
  ['인라인 코드 바로 뒤와 문장 가운데의 영어 소문자는 통과', '`korean-rewrite` skill을 호출합니다. 설치한 뒤 commit합니다.', false, 'doc'],
  ['공식 표기가 소문자인 이름과 경로는 통과', 'npm은 Node.js와 함께 설치됩니다. macOS에서 실행합니다. package.json을 고쳤습니다.', false, 'doc'],
  ['숫자 뒤에 붙인 달러', '비용은 0.095달러였습니다.', true, 'doc'],
  ['숫자 앞에 달러 기호를 붙인 금액과 앞에 숫자가 없거나 숫자와 사이에 다른 글자가 낀 달러는 통과', '비용은 $0.095였습니다. 달러화가 강세입니다. 1억 달러 규모입니다.', false, 'doc'],

  /* --- 제목 형식 --- */
  ['동사를 명사처럼 쓴 꼴로 끝나는 제목', '## 다시 설치하기\n\n설치 script를 다시 실행합니다.', true, 'doc'],
  ['관형형 어미 뒤에 띄어 쓴 `것`으로 끝나는 제목', '## 설치하면 바뀌는 것\n\n설정 파일이 바뀝니다.', true, 'doc'],
  ['업무 문서식 명사구로 쓴 제목은 통과', '## 재설치\n\n설치 script를 다시 실행합니다.\n\n## 설치 후 변경 사항\n\n설정 파일이 바뀝니다.', false, 'doc'],
  ['예시라는 뜻의 명사 `보기`로 쓴 제목과 코드 블록 안의 `#` 줄은 통과', '## 보기\n\n```sh\n# 다시 설치하기\n```', false, 'doc'],
  ['동사 `쓰다`에 `-기`를 붙인 꼴로 끝나는 제목', '## 메모로 PR 설명 쓰기\n\n메모를 받아 PR 설명을 씁니다.', true, 'doc'],
  ['원래 명사인 `띄어쓰기`로 끝나는 제목은 `-쓰기` 꼴이어도 통과', '## 맞춤법과 띄어쓰기\n\n띄어쓰기 규칙을 설명합니다.', false, 'doc'],

  /* --- 콜론 ---  이름표나 문장 뒤에 콜론을 쓴 줄은 오류입니다. 표기에 원래 들어가는 콜론과 값만 적는 이름표 뒤의 콜론은 잡지 않습니다. */
  ['이름표 뒤의 콜론', '검증: test를 모두 통과했습니다.', true, 'doc'],
  ['문장 끝의 콜론', '다음 항목을 확인해 주십시오:', true, 'chat'],
  ['이름표와 콜론 없이 쓴 문장은 통과', 'Test를 모두 통과했습니다.', false, 'doc'],
  ['시각, 출처의 쪽수, 주소에 든 콜론은 통과', '회의는 14:30에 시작합니다. 근거[1: 5쪽]는 https://example.com:8080/docs에 있습니다.', false, 'doc'],
  ['값만 적는 이름표 뒤의 콜론은 통과', '일시: 1월 8일 14:00', false, 'doc'],
  ['값만 적는 이름표 뒤에 문장을 쓰면 위반', '문의: 총무팀으로 연락해 주십시오.', true, 'doc'],
  ['Commit 제목의 종류 이름 뒤 콜론은 통과', 'fix: 설정 파일을 읽지 못하는 오류 수정', false, 'commit'],

  /* 함수나 도구를 실행하게 하는 일을 `부르다`로 쓴 문장은 경고입니다. 이름을 붙이는 `부르다`와 `불러오다`는 잡지 않습니다. */
  ['실행한다는 뜻의 `부르다`', 'Skill을 부르고 변경 사항을 확인하겠습니다.', true, 'doc'],
  ['`호출하다`는 통과', 'Skill을 호출하고 변경 사항을 확인하겠습니다.', false, 'doc'],
  ['이름을 붙이는 `부르다`는 통과', '이 agent를 검토 agent라고 부릅니다.', false, 'doc'],
  ['`불러오다`는 통과', '설정에서 plugin을 불러옵니다.', false, 'doc'],

  /* --- 격식 있는 문어체 --- */
  ['어려운 한자어', '금번 일정을 정리했습니다.', true, 'doc'],
  ['명사를 꾸미는 `향후`는 통과', '향후 일정을 정리했습니다.', false, 'doc'],
  ['시점을 밝히지 않은 `향후`', '향후 지점을 추가할 예정입니다.', true, 'doc'],
  ['기간을 밝힌 `향후`는 통과', '향후 3개월 동안 지점을 추가할 예정입니다.', false, 'doc'],
  ['문장 첫머리의 한자 관형사', '본 PR은 오류를 고칩니다.', true, 'doc'],
  ['관형사가 아닌 `본`은 통과', '앞에서 본 문서입니다. 본인 확인을 마쳤습니다.', false, 'doc'],
  ['구어 표현', '응답이 되게 빠릅니다.', true, 'doc'],
  /* 사건이나 현상이 일어난 일을 `나다`로 쓴 문장과 `견주다`를 쓴 문장은 경고입니다. 일어난다는 뜻이 아닌 `나다`와 `비용이 들다`는 잡지 않습니다. */
  ['사건 낱말 뒤의 `나다`', '이 설정에서는 오류가 납니다.', true, 'doc'],
  ['일어난다는 뜻이 아닌 `나다`는 통과', '두 결과는 차이가 납니다.', false, 'doc'],
  ['`비용이 들다`는 통과', '이 작업에는 비용이 듭니다.', false, 'doc'],
  ['`견주다`', '두 parser를 견주어 보았습니다.', true, 'doc'],
  /* 평가나 비교 결과를 `나쁘다`, `나빠지다`로 뭉뚱그린 문장은 경고입니다. 해롭다는 뜻이거나 기분을 말하는 `나쁘다`는 잡지 않습니다. */
  ['평가 결과를 뭉뚱그린 `나빠지다`', '나빠진 사례는 없었습니다.', true, 'doc'],
  ['무엇이 달라졌는지 밝힌 `저하되다`는 통과', '품질이 저하된 사례는 없었습니다.', false, 'doc'],
  ['해롭다는 뜻의 `나쁘다`는 통과', '담배는 건강에 나쁩니다.', false, 'doc'],

  /* --- 비유 표현, 상투적인 표현, 반복 표현 ---  세 규칙은 모두 경고입니다. */
  ['비유 표현', '이 보험이 소상공인의 버팀목이 되었습니다.', true, 'doc'],
  ['글자 그대로의 뜻으로 쓴 `맞물리다`는 통과', '톱니바퀴가 맞물려 돌아가지 않습니다.', false, 'doc'],
  ['상투적인 문장 틀', '핵심은 재고를 줄이는 것입니다.', true, 'doc'],
  ['명사를 꾸미는 `핵심`은 통과', '핵심 고객은 3곳입니다.', false, 'doc'],
  ['글자 그대로의 뜻으로 쓴 `렌즈`는 통과', '카메라 렌즈를 교체했습니다.', false, 'doc'],
  ['관점을 뜻하는 `렌즈`', '고객이라는 렌즈로 시장을 봅니다.', true, 'doc'],
  ['한 문단에서 두 번 쓴 `결국`', '결국 일정을 연기했습니다. 결국 비용도 증가했습니다.', true, 'doc'],
  ['문단을 나눠도 글 전체에서 두 번 쓴 `결국`', '결국 일정을 연기했습니다.\n\n결국 비용도 증가했습니다.', true, 'doc'],
  ['문단마다 한 번씩 쓴 `다양한`은 통과', '다양한 상품을 판매합니다.\n\n다양한 색상을 준비했습니다.\n\n다양한 크기를 선택할 수 있습니다.', false, 'doc'],

  /* --- 글의 구성 ---  모두 경고입니다. */
  ['조사 없이 이어 쓴 명사 여섯 개', '재고 관리 체계 개선 방안 검토를 요청했습니다.', true, 'doc'],
  ['조사와 동사로 이은 문장은 통과', '재고 관리 체계를 개선할 방안을 검토해 달라고 요청했습니다.', false, 'doc'],
  ['명사 하나를 겹겹이 꾸민 문장', '작성한 함수가 값을 쓰는 동작을 검증하는 test를 추가했습니다.', true, 'doc'],
  ['꾸미는 말이 서로 다른 명사에 붙은 문장은 통과', '통관이 보류된 이유는 서류에 기재된 번호가 당사가 신고한 번호와 다르기 때문입니다.', false, 'doc'],
  ['글의 순서만 알리는 제목', '## 결론\n\n비용이 감소했습니다.', true, 'doc'],

  /* --- 접속 부사 --- */
  ['이유 문장 바로 뒤의 그래서', 'Haiku 4.5 ID로 보낸 요청도 Sonnet 5로 호출합니다. 서울에는 Haiku model이 없기 때문입니다. 그래서 서비스는 model ID를 바꾸지 않아도 됩니다.', true, 'doc'],
  ['이유를 앞 문장 안으로 옮기고 따라서로 이으면 통과', '서울에는 Haiku model이 없으므로 Haiku 4.5 ID로 보낸 요청도 Sonnet 5로 호출합니다. 따라서 서비스는 model ID를 변경하지 않아도 됩니다.', false, 'doc'],
  ['원인 문장 뒤의 그래서는 통과', 'Test server가 중단됐습니다. 그래서 deploy가 하루 늦어졌습니다.', false, 'doc'],
  ['차별 소지가 있는 용어', 'Whitelist에 주소를 넣었습니다.', true, 'doc'],
  ['대체 용어는 통과', 'Allowlist에 주소를 넣었습니다.', false, 'doc'],
  /* 식별자 안은 산문이 아닙니다. */
  ['식별자 안의 낱말은 산문이 아니다', 'ADMIN_IP_WHITELIST 값을 바꿨습니다.', false, 'doc'],
  /* 인용한 오타는 직접 낸 오타가 아닙니다. */
  ['목록에 있는 오타는 위반', '작업이 됬습니다.', true, 'doc'],
  ['따옴표 안에 인용한 오타는 통과', '봇이 "작업이 됬습니다"라고 적었습니다.', false, 'doc'],
  ['한글 부정 접두사를 영어 어간에 붙인 표현', '이 경로는 비blocking 으로 동작합니다.', true, 'chat'],
  ['접두사 음절로 끝나는 한글 낱말은 통과', '장비 목록을 정리했습니다.', false, 'chat'],

  /* --- 한 문장에 든 영어 낱말 ---  문장을 나누라고 조언하는 규칙이므로 문장에만 적용합니다. */
  [
    '기본 설정에서는 영어 용어 수를 제한하지 않는다',
    'Plan을 stage에서 apply로 넘기고 worker가 state를 lock으로 잡습니다.',
    false,
    'doc',
  ],
  [
    '영어 낱말이 몰린 개조식 항목은 통과',
    '- Plan을 stage에서 apply로 넘기고 worker가 state를 lock으로 잡는 자리',
    false,
    'doc',
  ],
  /* 같은 낱말을 다섯 번 써도 낱말 하나로 계산합니다. */
  [
    '같은 낱말을 반복한 문장은 통과',
    'Plan을 다시 읽고 plan을 고치고 plan을 올리고 plan을 지운 뒤에 plan을 새로 만들었습니다.',
    false,
    'doc',
  ],

  ['코드 블록 안에도 표기 규칙을 적용한다', '아래를 확인합니다.\n```\n메세지 확인\n```', true, 'doc'],
  ['코드 블록 안의 한글 음차는 통과', '아래를 확인합니다.\n```\n테스트 서버 로그\n```', false, 'doc'],
  ['코드 블록 안의 명령어는 통과', '아래를 실행합니다.\n```\nterragrunt force-unlock 1234\n```', false, 'doc'],
  ['문서의 인용 구간은 통과', '받은 답변입니다.\n<!-- korean-style-quote -->\n> 확인해 보세요.\n<!-- /korean-style-quote -->', false, 'doc'],
  ['답변에서는 인용 구간 안도 위반', '받은 답변입니다.\n<!-- korean-style-quote -->\n> 확인해 보세요.\n<!-- /korean-style-quote -->', true, 'chat'],

  ['빈 텍스트는 통과', '', false, 'chat'],

  /* Claude Code가 commit 메시지와 PR 설명 끝에 붙이는 생성 표시를 잡는지 확인하는 케이스입니다. */
  ['commit 메시지의 Claude 공동 작성자 줄은 위반', '변경을 정리함.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>', true, 'commit'],
  ['사용자가 정한 공동 작성자 줄은 통과', '변경을 정리함.\n\nCo-Authored-By: mikdren <bot-sidekick@nerd.kim>', false, 'commit'],

  /* Commit 메시지 본문은 `~함`으로 끝냅니다. PR과 issue에 올리는 글에는 적용하지 않습니다. */
  ['합니다체로 끝낸 commit 메시지 본문', 'fix: 설정 파일 검사 수정\n\n설정 값을 수정하였습니다.', true, 'commit'],
  ['`~함`으로 끝낸 commit 메시지 본문은 통과', 'fix: 설정 파일 검사 수정\n\n설정 값을 수정함.', false, 'commit'],
  ['PR 글은 합니다체로 써도 통과', '설정 값을 수정하였습니다.', false, 'post'],

  /* --- Bot의 글 ---  여섯째 값은 `checkText`에 넘기는 검사 option입니다. `{ bot: true }`를 넘긴 글에만 `self-reference`를 적용합니다. */
  ['Bot의 글에서 자기 자신을 부른 `제가`는 위반', '제가 내일 다시 확인하겠습니다.', true, 'chat', '합니다체', { bot: true }],
  ['Bot의 글에서 1인칭 관형어 `제`는 위반', '그 작업에는 제 자격 증명에 없는 권한이 필요합니다.', true, 'chat', '합니다체', { bot: true }],
  ['Bot의 글이어도 다른 낱말에 든 `제가`와 `제1조`는 통과', '문제가 있어 제1조를 다시 읽었습니다.', false, 'chat', '합니다체', { bot: true }],
  ['Bot의 글이어도 1인칭이 아닌 `제 역할`과 `제 시간`은 통과', 'Cache가 제 역할을 하지 못했습니다. 작업은 제 시간에 끝났습니다.', false, 'chat', '합니다체', { bot: true }],

  /* --- 말투를 바꿔 실행하는 케이스 ---  말투마다 걸려야 하는 문장과 걸리면 안 되는 문장을 하나 이상씩 둡니다. */
  ['해요체로 정하면 해요체 문장은 통과', '확인했어요. 곧 알려 드릴게요.', false, 'chat', '해요체'],
  ['해요체로 정하면 합니다체 문장은 위반', '확인했습니다. 곧 알려 드리겠습니다.', true, 'chat', '해요체'],
  ['해요체로 정하면 `아니에요`도 통과', '이 값은 오류가 아니에요.', false, 'chat', '해요체'],
  ['혼용으로 정하면 합니다체 문장도 통과', '확인했습니다.', false, 'chat', '혼용'],
  ['혼용으로 정하면 해요체 문장도 통과', '확인했어요.', false, 'chat', '혼용'],
  ['혼용으로 정해도 `주다` 없는 명령형은 위반', '값을 직접 입력하십시오.', true, 'chat', '혼용'],
];

function runSelfCheck(r) {
  const tool = toolRoot();
  const reference = loadRules(join(tool, 'docs', basename(tool) === '.korean-style' ? 'defaults.md' : 'rules.md'));
  let failed = 0;
  for (const [label, input, expect, target, register = '합니다체', options = {}] of SELF_CHECK_CASES) {
    /* 자체 검사 케이스는 프로젝트 규칙 대신 도구에 들어 있는 기본 규칙으로 검사합니다. */
    const rules = withRegister(reference, register);
    let got;
    try {
      got = checkText(input, rules, target, options).length > 0;
    } catch (err) {
      got = `예외 ${err.message}`;
    }
    const ok = got === expect;
    if (!ok) failed += 1;
    writeOut(
      `${ok ? '  성공' : '  실패'} [${target}/${register}] ${label} (기대: ${expect ? '위반' : '통과'}, 결과: ${got === true ? '위반' : got === false ? '통과' : got})\n`,
    );
    if (!ok && typeof got === 'boolean') {
      writeOut(`        입력: ${JSON.stringify(input)}\n`);
      const v = checkText(input, rules, target, options);
      if (v.length > 0) writeOut(`${formatViolations(v, rules)}\n`);
    }
  }
  const where = r.source === null ? `기본값 (${r.reason})` : toProjectRelative(r.source, PROJECT_ROOT) ?? r.source;
  writeOut(`기본 규칙 문서: ${reference.source ?? '읽기 실패'}\n프로젝트 규칙 문서: ${where}\n`);
  if (r.source === null) {
    writeOut('규칙 문서를 읽지 못했으므로 위 검사를 모두 통과해도 이번 실행은 실패로 봅니다.\n');
  }
  const passed = failed === 0 && r.source !== null && reference.source !== null;
  if (passed) writeOut('자체 검사 통과\n');
  else if (failed > 0) writeOut(`자체 검사 실패: ${failed}건\n`);
  else writeOut('자체 검사 실패: 규칙 문서를 읽지 못했습니다.\n');
  return passed;
}

/* 도구에 들어 있는 기본 규칙 문서의 경로입니다. 설치한 프로젝트에서는 `.korean-style/docs/defaults.md`입니다. */
const defaultRulesDoc = () => join(toolRoot(), 'docs', basename(toolRoot()) === '.korean-style' ? 'defaults.md' : 'rules.md');

/* 문서에서 규칙 이름이 나오는 줄을 찾습니다. 문서를 열지 못하면 null을 돌려줍니다. */
function linesNaming(path, name) {
  let doc;
  try {
    doc = readFileSync(path, 'utf-8');
  } catch {
    return null;
  }
  return doc
    .split('\n')
    .map((line, i) => ({ line, n: i + 1 }))
    .filter(({ line }) => line.includes(`\`${name}\``) || line.includes(`| ${name} |`));
}

/*
 * 규칙 하나가 무엇을 잡는지 규칙 문서에서 찾아 보여 줍니다. 프로젝트 규칙 문서에 설명이 없으면 기본 규칙 문서에서 찾습니다. 직접 고친 예전 규칙 문서에는 새 규칙의 설명이 없을 수 있습니다.
 * `doc`은 설명을 찾을 규칙 문서이고 `docLabel`은 출력에 쓸 그 문서의 짧은 경로입니다.
 */
function explain(name, { doc, docLabel }) {
  const own = linesNaming(doc, name);
  if (own === null) {
    process.stderr.write(`규칙 문서를 열지 못했습니다: ${docLabel}\n`);
    return 2;
  }
  const fallback = own.length === 0 ? linesNaming(defaultRulesDoc(), name) ?? [] : [];
  const [label, hits] = own.length > 0 ? [docLabel, own] : [toProjectRelative(defaultRulesDoc(), PROJECT_ROOT) ?? defaultRulesDoc(), fallback];
  if (hits.length === 0) {
    writeOut(`${docLabel}에 ${JSON.stringify(name)} 설명이 없습니다.\n`);
    return 1;
  }
  for (const { line, n } of hits) writeOut(`${label}:${n}: ${line.trim()}\n`);
  return 0;
}

/* 규칙 문서를 못 읽었으면 위반이 없어도 통과라고 쓰지 않습니다. */
const passLabel = (r) => (r.source === null ? '위반 없음' : '통과');

/* 바꾼 표현을 한 줄로 보여 줍니다. */
const changedWords = (changes) => `변경한 표현: ${changes.map((change) => `${changeLabel(change)} ${change.count}곳`).join(', ')}`;

/* 파일에서 정해진 낱말을 바꿔 저장합니다. 바꾼 낱말이 없으면 파일을 다시 쓰지 않습니다. */
function fixFile(path, r, root, forced) {
  const rel = toProjectRelative(path, root) ?? path;
  const target = forced ?? targetForPath(rel, r);
  if (target === null) return [];
  const fixed = autoReplace(readFileSync(path, 'utf-8'), r, target, { path: rel });
  if (fixed.changes.length > 0) writeFileSync(path, fixed.text);
  return fixed.changes;
}

/* 통과로 보고해도 되는지를 종료 코드로 돌려줍니다. */
function exitCodeForPass(r, report = writeOut) {
  if (r.source !== null) return 0;
  report(`${r.reason} 금지 문자와 생성 표시, 답변의 호칭과 언어만 검사했으므로 통과로 보지 않습니다.\n`);
  return 1;
}

/* 표준 입력을 끝까지 읽습니다. */
function readStdin() {
  try {
    return readFileSync(0, 'utf-8');
  } catch {
    return '';
  }
}

function main() {
  const argv = process.argv.slice(2);
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i === -1 ? undefined : argv[i + 1];
  };
  const base = rules();
  /* 현재 directory가 규칙 문서를 따로 둔 하위 프로젝트에 들어 있으면 그 프로젝트의 규칙으로 글을 검사합니다. 파일은 파일마다 그 파일이 속한 프로젝트의 규칙으로 검사합니다. */
  const here = nestedProject(process.cwd(), PROJECT_ROOT);
  const r = here === null ? base : loadRules(here.doc);
  const rulesFor = projectRulesResolver(PROJECT_ROOT, base);

  if (argv.includes('--self-check')) process.exit(runSelfCheck(r) ? 0 : 1);

  if (argv.includes('--rules')) {
    writeOut(`규칙을 읽은 곳: ${r.source ?? `기본값 (${r.reason})`}\n`);
    writeOut(`말투: ${r.register}\n`);
    writeOut(`금지 어미: ${r.bannedRegisterEndings.join(', ') || '없음'}\n`);
    writeOut(`금지 문자: ${r.bannedChar.join(', ')}\n`);
    writeOut(
      `목록별 항목 수: 외래어 표기 ${r.loanwordSpelling.size}, 음차 ${r.bannedTransliteration.size}, 일반 뜻도 있는 음차 ${r.ambiguousTransliteration.size}, 번역어 ${r.bannedTranslation.size}, 번역투 ${r.translationesePatterns.size}, 직역 동사 ${r.literalVerbs.size}, 이중피동 ${r.doublePassive.size}, 어려운 한자어 ${r.hanjaWords.size}, 구어 ${r.colloquialWords.size}, 수정할 낱말 ${r.formalWords.size}, 사건 낱말 ${r.nativeVerbSubjects.length}, 고유어 동사와 형용사 ${r.nativeVerbs.size}, 보고서 용어 ${r.businessTerms.size}, 비유 표현 ${r.figurativeWords.size}, 상투적인 표현 ${r.cliches.size}, 반복 표현 ${r.maxRepeatsPerUnit.size + r.maxRepeatsPer1k.size}\n`,
    );
    writeOut(`Commit 메시지의 문장 끝: ${usesNominalEnding(r) ? '~함, ~됨, ~임' : r.register}\n`);
    process.exit(0);
  }

  if (argv.includes('--explain')) {
    const name = arg('--explain');
    if (name === undefined) {
      process.stderr.write('--explain 다음에 규칙 이름이 필요합니다.\n');
      process.exit(2);
    }
    /* 현재 directory가 하위 프로젝트에 들어 있으면 그 프로젝트의 규칙 문서에서 설명을 찾습니다. */
    const source = here === null ? { doc: rulesDocPath(PROJECT_ROOT), docLabel: RULES_DOC } : { doc: here.doc, docLabel: toProjectRelative(here.doc, PROJECT_ROOT) ?? here.doc };
    process.exit(explain(name, source));
  }

  const forced = arg('--target');
  if (forced !== undefined && !TARGETS.includes(forced)) {
    process.stderr.write(`--target은 ${TARGETS.join(', ')} 가운데 하나여야 합니다.\n`);
    process.exit(2);
  }
  /* `--bot`을 주면 bot이 쓴 글로 보고 `self-reference` 규칙도 적용합니다. */
  const bot = argv.includes('--bot');
  const fix = argv.includes('--fix');

  if (argv.includes('--text') || argv.includes('--stdin')) {
    const target = forced ?? 'chat';
    /* `--stdin`이 있으면 `--text`보다 우선합니다. */
    let text;
    if (argv.includes('--stdin')) {
      text = readStdin();
    } else {
      text = arg('--text');
      /* 문장을 빠뜨린 것을 빈 문장으로 읽지 않습니다. */
      if (text === undefined) {
        process.stderr.write('--text 다음에 문장이 필요합니다. 긴 글은 --stdin으로 넣으십시오.\n');
        process.exit(2);
      }
    }
    /* `--fix`를 주면 정해진 낱말을 바꾼 글만 표준 출력으로 내보냅니다. 검사 결과는 표준 오류로 내보내므로 바꾼 글을 파일에 그대로 담을 수 있습니다. */
    const fixed = fix ? autoReplace(text, r, target) : { text, changes: [] };
    const report = (line) => writeOut(line, fix ? 2 : 1);
    if (fix) writeOut(fixed.text);
    if (fixed.changes.length > 0) report(`${changedWords(fixed.changes)}\n`);
    const v = checkText(fixed.text, r, target, { bot });
    if (v.length === 0) {
      report(`${passLabel(r)} (${target})\n`);
      process.exit(exitCodeForPass(r, report));
    }
    report(`${formatViolations(v, r)}\n`);
    process.exit(argv.includes('--strict') || blockingViolations(v).length ? 1 : exitCodeForPass(r, report));
  }

  if (argv.includes('--file')) {
    const p = arg('--file');
    if (p === undefined) {
      process.stderr.write('--file 다음에 경로가 필요합니다.\n');
      process.exit(2);
    }
    const path = resolve(p);
    const own = rulesFor(path);
    const rel = toProjectRelative(path, PROJECT_ROOT) ?? path;
    if (fix) {
      const changes = fixFile(path, own.rules, own.root, forced);
      if (changes.length > 0) writeOut(`${rel}: ${changedWords(changes)}\n`);
    }
    const { target, violations } = checkFile(path, own.rules, own.root, forced, { bot });
    if (target === null) {
      writeOut(`검사 대상이 아닙니다: ${rel}\n`);
      process.exit(0);
    }
    if (violations.length === 0) {
      writeOut(`${passLabel(own.rules)}: ${rel} (${target})\n`);
      process.exit(exitCodeForPass(own.rules));
    }
    writeOut(`${formatViolations(violations, own.rules, `${rel} (${target})`)}\n`);
    process.exit(argv.includes('--strict') || blockingViolations(violations).length ? 1 : exitCodeForPass(own.rules));
  }

  if (argv.includes('--all')) {
    if (fix) {
      process.stderr.write('`--all`에는 `--fix`를 쓸 수 없습니다. 파일마다 `--file <경로> --fix`를 실행하십시오.\n');
      process.exit(2);
    }
    let bad = 0;
    let seen = 0;
    for (const p of listCheckableFiles(PROJECT_ROOT, base)) {
      const rel = toProjectRelative(p, PROJECT_ROOT) ?? p;
      const own = rulesFor(p);
      if (targetForPath(toProjectRelative(p, own.root) ?? p, own.rules) === null) continue;
      const { target, violations } = checkFile(p, own.rules, own.root);
      seen += 1;
      if (violations.length === 0) continue;
      if (argv.includes('--strict') || blockingViolations(violations).length) bad += 1;
      writeOut(`${formatViolations(violations, own.rules, `${rel} (${target})`)}\n`);
    }
    writeOut(bad === 0 ? `${passLabel(base)}: 파일 ${seen}개\n` : `파일 ${seen}개 가운데 ${bad}개가 검사를 통과하지 못했습니다.\n`);
    /* 규칙 문서를 못 읽었으면 위반이 없어도 종료 코드 1로 끝냅니다. */
    const guard = exitCodeForPass(base);
    process.exit(bad === 0 ? guard : 1);
  }

  process.stderr.write(
    '사용법: (--text <문장> | --stdin | --file <경로>) [--target chat|doc|comment|commit|post] [--bot] [--fix] [--strict] | --all [--strict] | --explain <규칙> | --rules | --self-check\n',
  );
  process.exit(2);
}

const invokedDirectly = isEntryPoint(import.meta.url);
if (invokedDirectly) main();
