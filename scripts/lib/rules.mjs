/* 규칙을 읽어 옵니다. */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { nestedProject } from './paths.mjs';

/* 규칙 블록을 여는 줄에 쓰는 info string입니다. */
export const RULE_FENCE = 'korean-style-rules';

/* 값이 여러 개인 키입니다. */
const LIST_KEYS = {
  'advisory-rules': 'advisoryRules',
  /* Hook이 Claude에게 알릴 경고 규칙입니다. Claude가 파일을 쓰거나 고칠 때 바뀐 문단에서 이 규칙에 걸리는 표현이 새로 생기면 hook이 알립니다. */
  'review-rules': 'reviewRules',
  /* 도구에 넘기는 글과 답변에서만 경고로 낮출 규칙입니다. 파일, commit 메시지, PR과 issue에 올리는 글에서는 오류로 둡니다. */
  'chat-advisory-rules': 'chatAdvisoryRules',
  /* 글을 차단하지 않고 걸린 낱말을 정해진 낱말로 변경할 규칙입니다. Hook과 답변 확인 mod는 바로 변경합니다. 명령줄에서 실행한 검사기는 위반으로 보고하고 `--fix`를 줄 때만 변경합니다. */
  'auto-replace-rules': 'autoReplaceRules',
  /* 답변, 질문과 파일 설명, commit 메시지, PR과 issue에 올리는 글에만 추가로 적용할 규칙입니다. */
  'message-replace-rules': 'messageReplaceRules',
  /* 이번 요청에 이 낱말이 있으면 답변의 음차, 실무 표현, 콜론을 치환하지 않고 말투와 콜론도 검사하지 않습니다. */
  'wording-requests': 'wordingRequests',
  /* 이번 요청에 이 낱말이 있으면 답변의 음차, 실무 표현, 콜론을 치환하지 않고 IT 용어 표, `business-terms`, `colon` 규칙도 적용하지 않습니다. */
  'general-reader-requests': 'generalReaderRequests',
  /* 최근 요청에 이 낱말이 있으면 사용자가 말투를 정한 것으로 보고 답변의 말투를 검사하지 않습니다. */
  'register-requests': 'registerRequests',
  /* 개발 글이 아니어도 흔히 쓰는 외래어입니다. 답변에 든 음차가 모두 이 목록에 있고 코드나 다른 IT 용어가 없으면 영어로 바꾸지 않습니다. */
  'everyday-loanwords': 'everydayLoanwords',
  /* 이 낱말이 동사 바로 앞이나 뒤에 있거나 같은 문장에서 동사에 가장 가까운 목적어이면 실무 표현으로 변경하지 않습니다. 동사가 `고쳐 쓰`처럼 이 목록에 적은 구절 안에서 시작할 때도 변경하지 않습니다. */
  'work-expression-exempt': 'workExpressionExempt',
  /* 답변 문단에 이 규칙의 경고가 있으면 표시하기 전에 Claude에게 한 번 수정하게 합니다. 오류가 있는 문단은 이 목록과 관계없이 수정하게 합니다. */
  'answer-rewrite-rules': 'answerRewriteRules',
  'banned-char': 'bannedChar',
  'banned-address': 'bannedAddress',
  'imperative-endings': 'imperativeEndings',
  'imperative-exempt': 'imperativeExempt',
  'banned-register-endings': 'bannedRegisterEndings',
  'conjunctive-adverbs': 'conjunctiveAdverbs',
  'connective-endings': 'connectiveEndings',
  /* 종결어미입니다. */
  'final-endings': 'finalEndings',
  'flattery-openers': 'flatteryOpeners',
  /* 답변 끝에 습관처럼 붙이는 인사와 답 앞에 붙이는 머리말입니다. */
  'filler-phrases': 'fillerPhrases',
  /* 조건을 붙여 다음 작업을 해 주겠다고 제안하는 문장을 찾을 때 쓰는 조건 표현과 끝맺는 표현입니다. */
  'offer-conditions': 'offerConditions',
  'offer-endings': 'offerEndings',
  /* Bot이 자기 자신을 부를 때 쓰면 `self-reference`로 잡을 1인칭 어절입니다. 끝에 `-`를 붙인 항목은 그 글자로 시작하는 어절을 모두 잡습니다. */
  'bot-self-words': 'botSelfWords',
  /* 뒤에 공백과 한글 낱말이 오면 1인칭 관형어로 보고 잡을 말입니다. */
  'bot-self-possessive': 'botSelfPossessive',
  /* `제 역할`, `제 시간`처럼 `제`를 1인칭이 아닌 뜻으로 자주 쓰는 구절입니다. 이 구절 안에서 시작한 말은 잡지 않습니다. */
  'bot-self-exempt': 'botSelfExempt',
  'nominalization-endings': 'nominalizationEndings',
  demonstratives: 'demonstratives',
  'needs-gloss': 'needsGloss',
  'negation-prefixes': 'negationPrefixes',
  'allowed-emoji-shortcode': 'allowedEmojiShortcodes',
  'doc-globs': 'docGlobs',
  'source-globs': 'sourceGlobs',
  'skip-globs': 'skipGlobs',
  'sweep-skip-dirs': 'sweepSkipDirs',
  'plural-quantifiers': 'pluralQuantifiers',
  /* 직역 동사 규칙에서 예외로 두는 영어 목적어입니다. */
  'literal-verb-exempt': 'literalVerbExempt',
  /* `object-verbs`의 동사가 이 구절 안에서 시작하면 잡지 않습니다. 이름을 붙이는 문장의 `라고 부`나 다른 낱말인 `불러오다`의 `불러오` 같은 구절을 적습니다. */
  'object-verb-exempt': 'objectVerbExempt',
  /* Claude Code가 commit 메시지와 PR 설명에 붙이는 생성 표시입니다. */
  'banned-attribution': 'bannedAttribution',
  /* 일반 독자가 읽는 글로 볼 경로 pattern입니다. 이 경로의 파일에는 IT 용어 표 규칙을 적용하지 않습니다. */
  'general-reader-globs': 'generalReaderGlobs',
  /* IT 용어 표, `hanja-words`, `colloquial-words`, `formal-words`, `business-terms`, `figurative-words`, `cliches`, `max-repeats-per-unit`, `max-repeats-per-1k`, `closing-adverbs`, `native-verbs`에 적은 말이 들어 있어도 잡지 않을 구절입니다. `푸시 알림`처럼 적습니다. */
  'term-exempt': 'termExempt',
  /* `translationese-patterns`에 적은 구절이 들어 있어도 번역투로 보지 않을 구절입니다. 근거를 뜻하는 `법에 의해` 같은 구절을 적습니다. */
  'translationese-exempt': 'translationeseExempt',
  /* 이유를 밝힌 문장을 끝내는 말입니다. */
  'reason-endings': 'reasonEndings',
  /* 이유 문장 바로 다음 문장 첫머리에 오면 알릴 접속 부사입니다. */
  'result-adverbs': 'resultAdverbs',
  /* 첫머리에 소문자로 써도 되는 영어 이름입니다. 이 키가 없는 규칙에서는 첫머리의 영어 소문자를 검사하지 않습니다. */
  'lowercase-start-exempt': 'lowercaseStartExempt',
  /* 값만 적을 때 콜론을 붙여도 되는 이름표입니다. 이 키가 없는 규칙에서는 콜론을 검사하지 않습니다. */
  'colon-exempt': 'colonExempt',
  /* 제목 끝에 오면 잡을 꼴입니다. `-하기`, `-ㄴ 것`처럼 문법서가 어미를 적는 방식으로 적습니다. 이 키가 없거나 값이 비어 있으면 제목 형식을 검사하지 않습니다. */
  'heading-form-endings': 'headingFormEndings',
  /* 제목 끝에 있어도 잡지 않을 낱말입니다. `띄어쓰기`처럼 원래 명사인 낱말을 적습니다. 앞에 `_`를 붙인 낱말은 제목이 그 낱말 하나뿐일 때만 잡지 않습니다. */
  'heading-form-exempt': 'headingFormExempt',
  /* 주어로 쓸 때 뒤에 `나다`, `생기다` 대신 `발생하다`를 쓸 낱말입니다. 검사기는 이 낱말이 주어일 때 뒤에 쓴 `나다`, `생기다`를 잡습니다. */
  'native-verb-subjects': 'nativeVerbSubjects',
  /* `native-verbs`의 활용형 가운데 명사와 형태가 같은 활용형입니다. `나다`의 활용형 `날`이 그 예입니다. 이 활용형은 하루를 뜻하는 명사 `날`과 형태가 같습니다. */
  'native-verb-noun-forms': 'nativeVerbNounForms',
  /* `native-verb-noun-forms`의 활용형은 바로 뒤에 이 목록의 어절이 올 때만 동사로 봅니다. `수`, `때`, `것-`처럼 적습니다. */
  'native-verb-bound-nouns': 'nativeVerbBoundNouns',
  /* 앞으로 할 일을 알리는 문장으로 볼 종결 표현입니다. `closing-adverbs`의 부사는 이 표현이 있는 문장에서만 찾습니다. */
  'future-endings': 'futureEndings',
  /* 지금과 비교한 문장인지 판단할 말입니다. 같은 문장이나 바로 앞 문장에 이 말이 있으면 `closing-adverbs`의 부사를 찾지 않습니다. */
  'closing-adverb-exempt': 'closingAdverbExempt',
  /* 해야 할 일을 말하는 문장으로 볼 종결 표현입니다. `해야 합니다`, `필요합니다`처럼 적습니다. */
  'obligation-endings': 'obligationEndings',
  /* 문단의 길이가 비슷한 글인지 판단할 문장 수입니다. 모든 문단의 문장 수가 여기에 적은 값 가운데 하나이면 알립니다. */
  'uniform-paragraph-sentences': 'uniformParagraphSentences',
  /* 문장으로 나열할 때 순서를 나타내는 낱말입니다. */
  'inline-number-words': 'inlineNumberWords',
  /* 글의 순서만 알리는 제목입니다. */
  'schematic-headings': 'schematicHeadings',
  /* 문장으로 볼 제목의 종결 표현입니다. */
  'sentence-heading-endings': 'sentenceHeadingEndings',
  /* 문단 첫머리에서 찾을 접속 부사와 순서를 나타내는 말입니다. */
  'paragraph-openers': 'paragraphOpeners',
  /* 괄호 설명의 첫머리에서 찾을 말입니다. */
  'parenthetical-openers': 'parentheticalOpeners',
  /* 조사 없이 이어 쓴 명사의 수를 계산할 때 낱말 하나로 볼 구절입니다. `검토 결과 공유`처럼 굳은 말을 적습니다. */
  'noun-chain-exempt': 'nounChainExempt',
};

/* 찾을 표현과 대신 쓸 후보를 짝지은 매핑 키입니다. */
const MAP_KEYS = {
  /* 이중피동도 `보여=보이`처럼 찾을 어간과 대신 쓸 어간을 짝지어 적습니다. */
  'double-passive': 'doublePassive',
  /* 개발자가 읽는 글에서 영어 원어로 써야 하는 IT 용어의 한글 음차입니다. */
  'banned-transliteration': 'bannedTransliteration',
  /* 일반 뜻으로도 흔히 쓰여서 경고로만 알릴 IT 용어의 한글 음차입니다. */
  'ambiguous-transliteration': 'ambiguousTransliteration',
  /* IT 용어를 옮긴 번역어입니다. 일반 뜻과 겹치므로 경고로만 알립니다. */
  'banned-translation': 'bannedTranslation',
  'required-spelling': 'requiredSpelling',
  'loanword-spelling': 'loanwordSpelling',
  'literal-verbs': 'literalVerbs',
  /* 정해 둔 낱말이 목적어일 때만 잡는 직역 동사입니다. 예전 검사기가 이 항목을 낱말 목록으로 잘못 읽지 않도록 `literal-verbs`와 다른 키에 둡니다. */
  'object-verbs': 'objectVerbs',
  'translationese-patterns': 'translationesePatterns',
  /* 제목이나 항목 이름 전체가 적어 둔 낱말 하나일 때만 잡는 번역투입니다. 이 키에 적는 `왜` 같은 낱말은 문장 안에서는 자연스러워서 `translationese-patterns`와 다른 키에 둡니다. */
  'translationese-headings': 'translationeseHeadings',
  'known-typos': 'knownTypos',
  /* 영어를 낱말 단위로 옮겨 만든 말과 대신 쓸 표현입니다. */
  calques: 'calques',
  'inclusive-terms': 'inclusiveTerms',
  /* 한자 관형사나 어려운 한자어와 대신 쓸 쉬운 말입니다. */
  'hanja-words': 'hanjaWords',
  /* 격식 있는 문어체에 쓰지 않는 구어 표현과 대신 쓸 말입니다. */
  'colloquial-words': 'colloquialWords',
  /* 격식 있는 문어체에서 다른 말로 수정할 낱말과 대신 쓸 말입니다. `날수` 대신 `일수`를 쓰는 것이 그 예입니다. */
  'formal-words': 'formalWords',
  /* 업무 글에 맞지 않는 비유 표현과 대신 쓸 말입니다. `버팀목이 되다=도움이 되다`처럼 동사를 기본형으로 적으면 활용형까지 찾습니다. */
  'figurative-words': 'figurativeWords',
  /* 새 정보 없이 습관처럼 쓰는 표현과 문장 틀입니다. 대신 쓸 말이나 안내를 `=` 뒤에 적습니다. `핵심은 ~ -입니다`처럼 앞말과 뒷말을 함께 적을 수 있습니다. */
  cliches: 'cliches',
  /* 문단, 목록 항목, 표의 행 하나에 쓸 수 있는 횟수를 정한 표현입니다. `결국=1`처럼 적습니다. */
  'max-repeats-per-unit': 'maxRepeatsPerUnit',
  /* 글 전체에 쓸 수 있는 횟수를 정한 표현입니다. 횟수는 한글 1,000자를 기준으로 적습니다. */
  'max-repeats-per-1k': 'maxRepeatsPer1k',
  /* 비유 표현으로 적은 말을 글자 그대로의 뜻으로 썼는지 판단할 낱말입니다. `렌즈=카메라|안경`처럼 적으면 `카메라`나 `안경`이 있는 문장의 `렌즈`는 알리지 않습니다. */
  'literal-contexts': 'literalContexts',
  /* 시점을 밝히지 않고 쓰면 알릴 부사입니다. `향후=`처럼 대신 쓸 말을 비운 부사는 답변, commit 메시지, PR과 issue에 올리는 글에서 삭제합니다. */
  'closing-adverbs': 'closingAdverbs',
  /* Commit 메시지의 문장 끝에서 짧게 줄일 표현입니다. `개선|수정>을 진행함=함`처럼 앞말과 함께 적습니다. */
  'commit-phrases': 'commitPhrases',
  /* 격식 있는 문어체에서 다른 말로 수정할 고유어 동사와 형용사의 활용형과 대신 쓸 말입니다. 검사기는 `@subject:`를 붙인 항목을 `native-verb-subjects`의 낱말이 주어일 때만 잡습니다. */
  'native-verbs': 'nativeVerbs',
  /* 실무 표현으로 바꿀 낱말입니다. 동사는 `고치다=수정하다`처럼 기본형으로 적고, `그 밖에`처럼 활용하지 않는 말은 글자 그대로 적습니다. */
  'work-expressions': 'workExpressions',
  /* 함께 쓴 말에 따라 다르게 치환할 실무 표현입니다. `토큰|키>을 바꾸다=교체하다`는 목적어를, `#일>안으로=내로`는 바로 앞말을, `만료가<임박=만료일이`는 바로 뒷말을 확인합니다. 대신 쓸 말을 비우면 치환하지 않습니다. */
  'work-expression-contexts': 'workExpressionContexts',
  /* 합니다체 문장에서 줄이지 않은 꼴로 바꿀 과거형입니다. `했=하였`처럼 적습니다. `감사했=`처럼 대신 쓸 말을 비우면 치환하지 않습니다. */
  'past-tense-forms': 'pastTenseForms',
  /* 보고서와 검토 의견에 맞지 않는 일상어와 대신 쓸 정식 용어입니다. */
  'business-terms': 'businessTerms',
  /* 숫자 뒤에 붙여 쓰면 알릴 통화 단위와 숫자 앞에 대신 붙일 통화 기호입니다. */
  'currency-symbols': 'currencySymbols',
};

/* 값이 숫자 하나인 키입니다. */
const NUMBER_KEYS = {
  'korean-required-min-chars': 'koreanRequiredMinChars',
  'max-comma-per-sentence': 'maxCommaPerSentence',
  'max-comma-segment-words': 'maxCommaSegmentWords',
  'enumeration-word-max': 'enumerationWordMax',
  /* 쉼표 수, 쉼표 구간 길이, 긴 문장 규칙에서 한국어 문장으로 볼 최소 한글 비율입니다. */
  'sentence-min-hangul-ratio': 'sentenceMinHangulRatio',
  /* 절로 볼 최소 어절 수입니다. */
  'clause-min-words': 'clauseMinWords',
  'max-connective-comma-per-1k': 'maxConnectiveCommaPer1k',
  'max-sentence-chars': 'maxSentenceChars',
  'max-bound-english-per-sentence': 'maxBoundEnglishPerSentence',
  'max-repeated-english-gloss': 'maxRepeatedEnglishGloss',
  'max-bold-per-unit': 'maxBoldPerUnit',
  /* 한 문장에 쓸 수 있는 수치의 개수입니다. 날짜, 시각, 버전, 번호는 수치로 계산하지 않습니다. */
  'max-figures-per-sentence': 'maxFiguresPerSentence',
  /* 괄호 하나에 쓸 수 있는 글자 수입니다. */
  'max-parenthesis-chars': 'maxParenthesisChars',
  /* `원인:` 같은 이름표 뒤에 이어 쓸 수 있는 문장 수입니다. */
  'max-label-sentences': 'maxLabelSentences',
  'max-demonstrative-per-1k': 'maxDemonstrativePer1k',
  'max-nominalization-per-1k': 'maxNominalizationPer1k',
  'max-suffix-jeok-per-1k': 'maxSuffixJeokPer1k',
  'max-particle-ui-per-1k': 'maxParticleUiPer1k',
  'density-rule-floor': 'densityRuleFloor',
  /* 밀도 규칙의 한도에 더하는 여유입니다. */
  'density-margin': 'densityMargin',
  /* 한글이 이 수 이상 들어간 글을 쓰기 전에 Claude는 `writing-skill`에 적힌 skill을 호출해야 합니다. */
  'writing-skill-min-hangul': 'writingSkillMinHangul',
  /* 한글이 이 수 이상 들어간 파일 내용, commit 메시지, PR과 issue에 올리는 글은 `writer-agent`에 적힌 agent가 써야 합니다. */
  'writer-agent-min-hangul': 'writerAgentMinHangul',
  /* 한글이 이 수 이상 들어간 답변도 `writer-agent`에 적힌 agent가 써야 합니다. 0이면 답변에는 요구하지 않습니다. */
  'writer-agent-answer-min-hangul': 'writerAgentAnswerMinHangul',
  /* 요청에서 쓴 한국어에 한글이 이 수 이상 들어 있어야 검토 model에게 보냅니다. */
  'reviewer-min-hangul': 'reviewerMinHangul',
  /* 답변은 한글이 이 수 이상일 때만 검토 model에게 보냅니다. 0이면 답변은 보내지 않습니다. */
  'reviewer-answer-min-hangul': 'reviewerAnswerMinHangul',
  /* 검토 model에게 한 번에 보내는 한글의 상한입니다. */
  'reviewer-max-hangul': 'reviewerMaxHangul',
  /* 검토 model의 답을 기다리는 시간(초)입니다. */
  'reviewer-timeout': 'reviewerTimeout',
  /* 한글이 이 수를 넘는 문단은 Claude에게 수정하게 하지 않고 정해진 낱말만 바꿉니다. */
  'answer-rewrite-max-hangul': 'answerRewriteMaxHangul',
  /* `~해야 합니다`처럼 해야 할 일을 말하는 문장으로 끝낼 수 있는 문단의 수입니다. 한글 1,000자를 기준으로 적습니다. */
  'max-obligation-per-1k': 'maxObligationPer1k',
  /* 글 전체의 문장 길이, 절을 이은 문장의 비율, 쉼표를 쓴 문장의 비율을 확인하기 시작할 문장 수입니다. */
  'min-composition-sentences': 'minCompositionSentences',
  /* 가장 긴 문장과 가장 짧은 문장의 글자 수 차이가 이 값 이하이면 문장의 길이가 비슷하다고 알립니다. */
  'uniform-sentence-gap': 'uniformSentenceGap',
  'min-uniform-paragraphs': 'minUniformParagraphs',
  'min-linked-sentence-ratio': 'minLinkedSentenceRatio',
  'max-comma-sentence-ratio': 'maxCommaSentenceRatio',
  /* 한 문단에서 같은 말로 끝내며 이어 쓸 수 있는 문장 수입니다. */
  'max-same-endings': 'maxSameEndings',
  'max-inline-numbers': 'maxInlineNumbers',
  /* 문단 없이 이어 쓸 수 있는 목록의 수입니다. */
  'max-list-run': 'maxListRun',
  'max-sentence-headings': 'maxSentenceHeadings',
  'max-opener-run': 'maxOpenerRun',
  /* 강조하려고 따옴표를 붙일 수 있는 말의 수입니다. 한글 1,000자를 기준으로 적습니다. */
  'max-quoted-emphasis': 'maxQuotedEmphasis',
  /* `'소유'에서 '공유'로`처럼 따옴표로 대비할 수 있는 횟수입니다. */
  'max-quoted-shifts': 'maxQuotedShifts',
  'max-parenthetical-notes': 'maxParentheticalNotes',
  /* 조사 없이 이어 쓸 수 있는 명사의 수입니다. */
  'max-noun-chain': 'maxNounChain',
  /* 한 절에서 겹쳐 쓸 수 있는 꾸미는 말의 수입니다. */
  'max-nested-modifiers': 'maxNestedModifiers',
  'max-abstract-suffix-per-1k': 'maxAbstractSuffixPer1k',
  /* 괄호 안에 영어를 덧붙일 수 있는 용어의 수입니다. 한글 1,000자를 기준으로 적습니다. */
  'max-english-gloss-per-1k': 'maxEnglishGlossPer1k',
  /* `closing-adverbs`의 부사로 시작한 문장을 찾을 글 뒷부분의 비율입니다. 0.3이면 마지막 30%의 문장에서 찾습니다. */
  'closing-adverb-tail-ratio': 'closingAdverbTailRatio',
  /* 합니다체나 해요체 문장과 해라체 문장이 각각 이 수 이상이면 말투를 섞어 썼다고 알립니다. */
  'min-mixed-register-sentences': 'minMixedRegisterSentences',
  /* 영어 문장과 번역을 함께 적을 수 있는 인용의 수입니다. */
  'max-translated-quotes': 'maxTranslatedQuotes',
};

/* 언어마다 숫자를 따로 두는 키입니다. */
const KEYED_NUMBER_KEYS = {
  'max-contrast-per-1k': 'maxContrastPer1k',
};

/* 값이 문자열 하나인 키입니다. */
const STRING_KEYS = {
  register: 'register',
  /* 한국어를 쓰기 전에 session마다 한 번 호출해야 하는 skill입니다. 비워 두면 요구하지 않습니다. */
  'writing-skill': 'writingSkill',
  /* 한글이 많은 글을 맡길 agent입니다. 비워 두면 요구하지 않습니다. */
  'writer-agent': 'writerAgent',
  /* Claude가 요청에서 쓴 한국어를 따로 읽게 할 검토 model입니다. 비워 두면 검토하지 않습니다. */
  'reviewer-model': 'reviewerModel',
  /* 답변을 표시하기 전에 할 일입니다. `rewrite`이면 정해진 낱말을 바꾸고 문제가 있는 문단은 Claude에게 수정하게 합니다. `replace`이면 낱말만 바꾸고, `off`이면 답변을 그대로 표시합니다. */
  'answer-gate': 'answerGate',
  /* 문서에서 `<!-- 이 값 -->` 줄과 `<!-- /이 값 -->` 줄 사이는 다른 글을 그대로 옮긴 인용으로 보고 검사하지 않습니다. */
  'quote-marker': 'quoteMarker',
  /* Commit 메시지의 문장을 끝낼 말입니다. `함`이면 `수정하였습니다`를 `수정함`으로 변경합니다. 비워 두면 프로젝트의 말투를 따릅니다. */
  'commit-ending': 'commitEnding',
};

/* 값을 비워 적으면 빈 문자열로 읽을 키입니다. 비우면 그 기능을 사용하지 않습니다. 나머지 문자열 키는 값을 비우면 기본값을 사용합니다. */
const EMPTY_STRING_KEYS = new Set(['writing-skill', 'writer-agent', 'reviewer-model', 'quote-marker', 'commit-ending']);

/* 도구 입력 필드를 지정하는 키입니다. */
const TOOL_FIELD_KEYS = {
  'chat-tool-fields': 'chatToolFields',
  'agent-tool-fields': 'agentToolFields',
};

/* 규칙 블록에서 읽는 키 이름입니다. `docs/rules.md`의 키 설명 표가 이 키를 모두 설명하는지 test가 확인합니다. */
export const RULE_KEYS = [LIST_KEYS, MAP_KEYS, NUMBER_KEYS, KEYED_NUMBER_KEYS, STRING_KEYS, TOOL_FIELD_KEYS].flatMap((keys) => Object.keys(keys));

/* 말투별 금지 어미 표입니다. */
export const REGISTER_BANNED_ENDINGS = {
  합니다체: ['세요', '셔요', '에요', '예요', '아요', '어요', '해요'],
  /* 해요체를 골랐으면 합니다체 어미가 섞이지 않아야 합니다. */
  해요체: ['니다'],
  혼용: [],
};

/* Claude Code가 commit 메시지와 PR 설명에 붙이는 생성 표시입니다. `banned-attribution` 키가 없는 예전 규칙을 쓰거나 규칙 문서를 읽지 못했을 때도 이 목록으로 검사합니다. */
export const DEFAULT_ATTRIBUTION = ['Generated with [Claude Code]', 'Generated with Claude Code', 'noreply@anthropic.com'];

/* 같은 말투를 가리키는 다른 이름입니다. 이 도구는 0.3.0까지 합니다체를 `다나까체`라고 불렀습니다. 국립국어원 문법 용어로는 하십시오체라고 합니다. */
export const REGISTER_ALIASES = { 다나까체: '합니다체', 하십시오체: '합니다체' };

/* 말투 이름을 이 도구가 쓰는 이름으로 바꿉니다. 모르는 이름은 그대로 돌려줍니다. */
export function canonicalRegister(name) {
  return Object.hasOwn(REGISTER_ALIASES, name) ? REGISTER_ALIASES[name] : name;
}

/* 말투만 바꾼 규칙 사본을 돌려줍니다. */
export function withRegister(rules, name) {
  const register = canonicalRegister(name);
  if (register === rules.register) return rules;
  const fromTable = new Set(REGISTER_BANNED_ENDINGS[rules.register] ?? []);
  const endings = rules.bannedRegisterEndings.filter((ending) => !fromTable.has(ending));
  for (const ending of REGISTER_BANNED_ENDINGS[register] ?? []) {
    if (!endings.includes(ending)) endings.push(ending);
  }
  return { ...rules, register, bannedRegisterEndings: endings };
}

const FALLBACK = {
  advisoryRules: [],
  reviewRules: [],
  chatAdvisoryRules: [],
  autoReplaceRules: [],
  messageReplaceRules: [],
  wordingRequests: [],
  generalReaderRequests: [],
  registerRequests: [],
  everydayLoanwords: [],
  workExpressionExempt: [],
  answerRewriteRules: [],
  register: '합니다체',
  bannedChar: ['middot', 'em-dash', 'emoji', 'hanja', 'kana'],
  bannedAddress: ['당신'],
  imperativeEndings: [],
  imperativeExempt: [],
  bannedRegisterEndings: [],
  conjunctiveAdverbs: [],
  connectiveEndings: [],
  finalEndings: [],
  doublePassive: new Map(),
  flatteryOpeners: [],
  fillerPhrases: [],
  offerConditions: [],
  offerEndings: [],
  botSelfWords: [],
  botSelfPossessive: [],
  botSelfExempt: [],
  nominalizationEndings: [],
  demonstratives: [],
  needsGloss: [],
  negationPrefixes: [],
  allowedEmojiShortcodes: [],
  docGlobs: [],
  sourceGlobs: [],
  skipGlobs: [],
  sweepSkipDirs: ['.git', 'node_modules', 'dist', 'coverage', 'build', '.next', 'vendor'],
  pluralQuantifiers: [],
  literalVerbExempt: [],
  objectVerbExempt: [],
  bannedAttribution: DEFAULT_ATTRIBUTION,
  generalReaderGlobs: [],
  termExempt: [],
  translationeseExempt: [],
  reasonEndings: [],
  resultAdverbs: [],
  /* 키가 없는 예전 규칙이나 읽지 못한 규칙에서는 첫머리의 영어 소문자를 검사하지 않습니다. */
  lowercaseStartExempt: null,
  colonExempt: null,
  /* 키가 없는 예전 규칙이나 읽지 못한 규칙에서는 제목 형식을 검사하지 않습니다. */
  headingFormEndings: [],
  headingFormExempt: [],
  nativeVerbSubjects: [],
  nativeVerbNounForms: [],
  nativeVerbBoundNouns: [],
  futureEndings: [],
  closingAdverbExempt: [],
  obligationEndings: [],
  uniformParagraphSentences: [],
  inlineNumberWords: [],
  schematicHeadings: [],
  sentenceHeadingEndings: [],
  paragraphOpeners: [],
  parentheticalOpeners: [],
  nounChainExempt: [],
  bannedTransliteration: new Map(),
  ambiguousTransliteration: new Map(),
  bannedTranslation: new Map(),
  requiredSpelling: new Map(),
  loanwordSpelling: new Map(),
  literalVerbs: new Map(),
  objectVerbs: new Map(),
  translationesePatterns: new Map(),
  translationeseHeadings: new Map(),
  knownTypos: new Map(),
  calques: new Map(),
  inclusiveTerms: new Map(),
  hanjaWords: new Map(),
  colloquialWords: new Map(),
  formalWords: new Map(),
  figurativeWords: new Map(),
  cliches: new Map(),
  maxRepeatsPerUnit: new Map(),
  maxRepeatsPer1k: new Map(),
  literalContexts: new Map(),
  closingAdverbs: new Map(),
  commitPhrases: new Map(),
  nativeVerbs: new Map(),
  workExpressions: new Map(),
  workExpressionContexts: new Map(),
  pastTenseForms: new Map(),
  businessTerms: new Map(),
  currencySymbols: new Map(),
  chatToolFields: new Map(),
  agentToolFields: new Map(),
  maxContrastPer1k: {},
  /* 키가 없는 예전 규칙이나 읽지 못한 규칙에서도 기본 인용 표시를 씁니다. 끄려면 규칙 문서에서 값을 비웁니다. */
  quoteMarker: 'korean-style-quote',
  /* koreanRequiredMinChars와 max로 시작하는 한도는 0으로 두면 그 규칙이 꺼집니다. */
  koreanRequiredMinChars: 40,
  maxCommaPerSentence: 0,
  maxCommaSegmentWords: 0,
  /* 쉼표로 나눈 구간이 이 어절 수 이하여야 나열 항목으로 봅니다. */
  enumerationWordMax: 3,
  /* 쉼표 수, 쉼표 구간 길이, 긴 문장 규칙에서 한국어 문장으로 볼 최소 한글 비율입니다. */
  sentenceMinHangulRatio: 0,
  /* 절로 볼 최소 어절 수입니다. */
  clauseMinWords: 2,
  maxConnectiveCommaPer1k: 0,
  maxSentenceChars: 0,
  maxBoundEnglishPerSentence: 0,
  maxRepeatedEnglishGloss: 0,
  maxBoldPerUnit: 0,
  maxFiguresPerSentence: 0,
  maxParenthesisChars: 0,
  maxLabelSentences: 0,
  maxDemonstrativePer1k: 0,
  maxNominalizationPer1k: 0,
  maxSuffixJeokPer1k: 0,
  maxParticleUiPer1k: 0,
  densityRuleFloor: 4,
  /* 여유의 기본값은 일부러 0으로 둡니다. */
  densityMargin: 0,
  /* `writing-skill` 키가 없는 예전 규칙에서도 `korean-rewrite` skill을 요구합니다. 끄려면 규칙 문서에서 값을 비웁니다. */
  writingSkill: 'korean-rewrite',
  writingSkillMinHangul: 20,
  /* `writer-agent` 키가 없는 예전 규칙에서도 이 agent가 설치되어 있으면 글을 맡기라고 요구합니다. */
  writerAgent: 'korean-writer',
  writerAgentMinHangul: 200,
  /* 답변까지 맡기면 작업하던 Claude가 메모와 돌려받은 글을 한 번씩 더 출력해야 하므로 기본값은 0입니다. */
  writerAgentAnswerMinHangul: 0,
  /* `reviewer-model` 키가 없는 예전 규칙에서도 검토합니다. 끄려면 규칙 문서에서 값을 비웁니다. */
  reviewerModel: 'sonnet',
  reviewerMinHangul: 10,
  reviewerAnswerMinHangul: 30,
  reviewerMaxHangul: 6000,
  reviewerTimeout: 90,
  answerGate: 'rewrite',
  answerRewriteMaxHangul: 1500,
  /* 글의 구성을 확인하는 한도는 모두 0입니다. 그래서 키가 없는 예전 규칙에서는 글의 구성을 검사하지 않습니다. */
  maxObligationPer1k: 0,
  minCompositionSentences: 0,
  uniformSentenceGap: 0,
  minUniformParagraphs: 0,
  minLinkedSentenceRatio: 0,
  maxCommaSentenceRatio: 0,
  maxSameEndings: 0,
  maxInlineNumbers: 0,
  maxListRun: 0,
  maxSentenceHeadings: 0,
  maxOpenerRun: 0,
  maxQuotedEmphasis: 0,
  maxQuotedShifts: 0,
  maxParentheticalNotes: 0,
  maxNounChain: 0,
  maxNestedModifiers: 0,
  maxAbstractSuffixPer1k: 0,
  /* 키가 없는 예전 규칙에서는 commit 메시지도 프로젝트의 말투를 따릅니다. */
  commitEnding: '',
};

/* 목록과 표를 새로 만들어 돌려줍니다. */
function freshRules() {
  return {
    ...FALLBACK,
    advisoryRules: [],
    reviewRules: [],
    chatAdvisoryRules: [],
    autoReplaceRules: [],
    messageReplaceRules: [],
    wordingRequests: [],
    generalReaderRequests: [],
    registerRequests: [],
    everydayLoanwords: [],
    workExpressionExempt: [],
    answerRewriteRules: [],
    bannedChar: [],
    bannedAddress: [],
    imperativeEndings: [],
    imperativeExempt: [],
    bannedRegisterEndings: [],
    conjunctiveAdverbs: [],
    connectiveEndings: [],
    finalEndings: [],
    doublePassive: new Map(),
    flatteryOpeners: [],
    fillerPhrases: [],
    offerConditions: [],
    offerEndings: [],
    botSelfWords: [],
    botSelfPossessive: [],
    botSelfExempt: [],
    nominalizationEndings: [],
    demonstratives: [],
    needsGloss: [],
    negationPrefixes: [],
    allowedEmojiShortcodes: [],
    docGlobs: [],
    sourceGlobs: [],
    skipGlobs: [],
    sweepSkipDirs: [],
    pluralQuantifiers: [],
    literalVerbExempt: [],
    objectVerbExempt: [],
    /* 키가 없으면 null로 남겨 두고 `withMinimum`에서 기본 목록으로 채웁니다. */
    bannedAttribution: null,
    generalReaderGlobs: [],
    termExempt: [],
    translationeseExempt: [],
    reasonEndings: [],
    resultAdverbs: [],
    /* 키가 없으면 null로 남겨 두고 첫머리의 영어 소문자를 검사하지 않습니다. 값을 비우면 예외 없이 검사합니다. */
    lowercaseStartExempt: null,
    colonExempt: null,
    headingFormEndings: [],
    headingFormExempt: [],
    nativeVerbSubjects: [],
    nativeVerbNounForms: [],
    nativeVerbBoundNouns: [],
    futureEndings: [],
    closingAdverbExempt: [],
    obligationEndings: [],
    uniformParagraphSentences: [],
    inlineNumberWords: [],
    schematicHeadings: [],
    sentenceHeadingEndings: [],
    paragraphOpeners: [],
    parentheticalOpeners: [],
    nounChainExempt: [],
    bannedTransliteration: new Map(),
    ambiguousTransliteration: new Map(),
    bannedTranslation: new Map(),
    requiredSpelling: new Map(),
    loanwordSpelling: new Map(),
    literalVerbs: new Map(),
    objectVerbs: new Map(),
    translationesePatterns: new Map(),
    translationeseHeadings: new Map(),
    knownTypos: new Map(),
    calques: new Map(),
    inclusiveTerms: new Map(),
    hanjaWords: new Map(),
    colloquialWords: new Map(),
    formalWords: new Map(),
    figurativeWords: new Map(),
    cliches: new Map(),
    maxRepeatsPerUnit: new Map(),
    maxRepeatsPer1k: new Map(),
    literalContexts: new Map(),
    closingAdverbs: new Map(),
    commitPhrases: new Map(),
    nativeVerbs: new Map(),
    workExpressions: new Map(),
    workExpressionContexts: new Map(),
    pastTenseForms: new Map(),
    businessTerms: new Map(),
    currencySymbols: new Map(),
    chatToolFields: new Map(),
    agentToolFields: new Map(),
    maxContrastPer1k: {},
  };
}

function putMapping(map, values) {
  for (const pair of values) {
    const eq = pair.indexOf('=');
    if (eq <= 0) {
      const only = pair.trim();
      if (only.length > 0) map.set(only, '');
      continue;
    }
    map.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

/* 규칙 블록을 해석합니다. */
export function parseRuleBlock(body) {
  const rules = freshRules();
  for (const rawLine of body.split('\n')) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    const m = /^([a-z][a-z0-9-]*)\s*:\s*(.*)$/.exec(line);
    if (m === null) continue;
    const key = m[1];
    const values = m[2]
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0);

    if (STRING_KEYS[key] !== undefined) {
      if (values[0] !== undefined || EMPTY_STRING_KEYS.has(key)) rules[STRING_KEYS[key]] = values[0] ?? '';
      continue;
    }
    if (LIST_KEYS[key] !== undefined) {
      /* `banned-attribution:`처럼 값을 비우면 빈 목록이 되어 검사가 꺼집니다. */
      rules[LIST_KEYS[key]] ??= [];
      rules[LIST_KEYS[key]].push(...values);
      continue;
    }
    if (MAP_KEYS[key] !== undefined) {
      putMapping(rules[MAP_KEYS[key]], values);
      continue;
    }
    if (NUMBER_KEYS[key] !== undefined) {
      const n = Number.parseFloat(values[0] ?? '');
      if (Number.isFinite(n)) rules[NUMBER_KEYS[key]] = n;
      continue;
    }
    if (KEYED_NUMBER_KEYS[key] !== undefined) {
      for (const pair of values) {
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        const n = Number.parseFloat(pair.slice(eq + 1).trim());
        if (Number.isFinite(n)) rules[KEYED_NUMBER_KEYS[key]][pair.slice(0, eq).trim()] = n;
      }
      continue;
    }
    const toolFieldKey = TOOL_FIELD_KEYS[key];
    if (toolFieldKey !== undefined) {
      /* 각 항목은 `도구이름.필드이름` 꼴입니다. */
      for (const entry of values) {
        const dot = entry.indexOf('.');
        if (dot <= 0) continue;
        const tool = entry.slice(0, dot).trim();
        const field = entry.slice(dot + 1).trim();
        if (field.length === 0) continue;
        const set = rules[toolFieldKey].get(tool) ?? new Set();
        set.add(field);
        rules[toolFieldKey].set(tool, set);
      }
      continue;
    }
  }

  /* 예전 이름으로 적은 말투를 이 도구가 쓰는 이름으로 바꾸고 그 말투에 맞는 금지 어미를 추가합니다. */
  rules.register = canonicalRegister(rules.register);
  for (const ending of REGISTER_BANNED_ENDINGS[rules.register] ?? []) {
    if (!rules.bannedRegisterEndings.includes(ending)) rules.bannedRegisterEndings.push(ending);
  }

  return withMinimum(rules);
}

/* 금지 문자, 금지 호칭, 건너뛸 directory 목록이 비어 있거나 생성 표시 키가 없으면 기본값으로 채웁니다. */
function withMinimum(rules) {
  if (rules.bannedChar.length === 0) rules.bannedChar = [...FALLBACK.bannedChar];
  if (rules.bannedAddress.length === 0) rules.bannedAddress = [...FALLBACK.bannedAddress];
  if (rules.sweepSkipDirs.length === 0) rules.sweepSkipDirs = [...FALLBACK.sweepSkipDirs];
  if (rules.bannedAttribution === null) rules.bannedAttribution = [...DEFAULT_ATTRIBUTION];
  return rules;
}

/* 규칙 문서를 읽습니다. */
export function loadRules(docPath) {
  let src;
  try {
    /* Git이 줄바꿈을 CRLF로 변경하도록 설정한 컴퓨터에서도 규칙을 읽을 수 있게 합니다. */
    src = readFileSync(docPath, 'utf-8').replaceAll('\r\n', '\n');
  } catch {
    return { ...withMinimum(freshRules()), source: null, reason: `규칙 문서(${docPath})를 열지 못했습니다.` };
  }
  const block = new RegExp('```' + RULE_FENCE + '\\n([\\s\\S]*?)```').exec(src);
  if (block === null) {
    return { ...withMinimum(freshRules()), source: null, reason: `${docPath}에 ${RULE_FENCE} 블록이 없습니다.` };
  }
  return { ...parseRuleBlock(block[1]), source: docPath, reason: null };
}

/*
 * 파일 경로를 받아 그 파일에 적용할 규칙과 경로 pattern의 기준 directory를 돌려주는 함수를 만듭니다.
 * `root` 아래에서 규칙 문서를 따로 둔 프로젝트의 파일이면 그 프로젝트의 규칙과 root directory를 돌려줍니다(`nestedProject`). 그 밖의 파일이면 `rules`와 `root`를 그대로 돌려줍니다.
 * 같은 규칙 문서는 한 번만 읽습니다.
 */
export function projectRulesResolver(root, rules) {
  const loaded = new Map();
  return (path) => {
    const nested = nestedProject(dirname(resolve(path)), root);
    if (nested === null) return { root, rules };
    if (!loaded.has(nested.doc)) loaded.set(nested.doc, loadRules(nested.doc));
    return { root: nested.root, rules: loaded.get(nested.doc) };
  };
}

/* 규칙 문서의 IT 용어 표 세 개(`banned-transliteration`, `ambiguous-transliteration`, `banned-translation`)에 낱말이 하나라도 있는지 봅니다. 세 표를 모두 비운 프로젝트는 IT 용어 표기를 검사하지 않습니다. */
export function checksTermSpelling(rules) {
  return rules.bannedTransliteration.size + rules.ambiguousTransliteration.size + rules.bannedTranslation.size > 0;
}

/* 코드 블록 안쪽을 다시 볼 때 쓰는 규칙입니다. 코드 블록에는 명령 출력과 예시 답변처럼 옮겨 적은 글이 많습니다. 코드 블록 안의 `#` 줄은 shell script나 설정 파일의 주석이거나 Markdown 예시의 제목입니다. 따라서 IT 용어 표, 한자어, 구어 낱말, 격식 있는 문어체에서 다른 말로 수정할 낱말, 비유 표현, 상투적인 표현, 반복 표현, 접속 부사, 첫머리의 영어 소문자, 금액 표기, 제목 형식, 콜론 규칙도 적용하지 않습니다. 글의 구성도 확인하지 않습니다. 사용자가 복사해 쓸 글을 담은 코드 블록의 commit 종결 표현은 본문과 함께 이미 확인했으므로 여기서는 확인하지 않습니다. */
export function fenceRules(rules) {
  return {
    ...rules,
    autoReplaceRules: [],
    messageReplaceRules: [],
    workExpressions: new Map(),
    workExpressionContexts: new Map(),
    pastTenseForms: new Map(),
    businessTerms: new Map(),
    lowercaseStartExempt: null,
    colonExempt: null,
    currencySymbols: new Map(),
    headingFormEndings: [],
    bannedChar: rules.bannedChar.filter((name) => name !== 'emoji'),
    imperativeEndings: [],
    needsGloss: [],
    negationPrefixes: [],
    calques: new Map(),
    bannedTransliteration: new Map(),
    ambiguousTransliteration: new Map(),
    bannedTranslation: new Map(),
    hanjaWords: new Map(),
    colloquialWords: new Map(),
    formalWords: new Map(),
    figurativeWords: new Map(),
    cliches: new Map(),
    maxRepeatsPerUnit: new Map(),
    maxRepeatsPer1k: new Map(),
    closingAdverbs: new Map(),
    commitEnding: '',
    obligationEndings: [],
    inlineNumberWords: [],
    schematicHeadings: [],
    paragraphOpeners: [],
    parentheticalOpeners: [],
    nativeVerbs: new Map(),
    reasonEndings: [],
    resultAdverbs: [],
    conjunctiveAdverbs: [],
    connectiveEndings: [],
    demonstratives: [],
    pluralQuantifiers: [],
    inclusiveTerms: new Map(),
    nominalizationEndings: [],
    doublePassive: new Map(),
    flatteryOpeners: [],
    fillerPhrases: [],
    offerConditions: [],
    offerEndings: [],
    translationesePatterns: new Map(),
    translationeseHeadings: new Map(),
    literalVerbs: new Map(),
    objectVerbs: new Map(),
    maxCommaPerSentence: 0,
    maxCommaSegmentWords: 0,
    maxConnectiveCommaPer1k: 0,
    maxSentenceChars: 0,
    maxBoundEnglishPerSentence: 0,
    maxRepeatedEnglishGloss: 0,
    maxEnglishGlossPer1k: 0,
    maxBoldPerUnit: 0,
    maxFiguresPerSentence: 0,
    maxParenthesisChars: 0,
    maxLabelSentences: 0,
    maxDemonstrativePer1k: 0,
    maxNominalizationPer1k: 0,
    maxSuffixJeokPer1k: 0,
    maxParticleUiPer1k: 0,
    maxContrastPer1k: {},
    minCompositionSentences: 0,
    minUniformParagraphs: 0,
    maxSameEndings: 0,
    maxInlineNumbers: 0,
    maxListRun: 0,
    maxSentenceHeadings: 0,
    maxQuotedEmphasis: 0,
    maxQuotedShifts: 0,
    maxNounChain: 0,
    maxNestedModifiers: 0,
    maxAbstractSuffixPer1k: 0,
    minMixedRegisterSentences: 0,
    maxTranslatedQuotes: 0,
    koreanRequiredMinChars: 0,
  };
}
