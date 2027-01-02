---
name: korean-style
description: 한국어 검사 규칙을 확인하거나 변경할 때와 어색한 한국어 표현의 원인을 찾을 때 씁니다.
---

# 한국어 검사 규칙 확인

Output style은 `.claude/output-styles/korean-style.md`에 있습니다. 이미 적용된 session이면 다시 읽지 않습니다.

<!-- register:begin -->
말투는 합니다체입니다. 서술은 `~합니다`로, 요청은 `~해 주십시오`로 끝냅니다. 답변과 메시지의 과거형은 `수정하였습니다`처럼 줄이지 않고 씁니다. 다만, commit 메시지 본문은 `~함`으로 끝냅니다. `~해요`, `~하세요` 같은 해요체를 섞지 않습니다. 예를 들어 `cache 무효화 후 재deploy 필요`는 `Cache를 무효화한 뒤 다시 deploy해야 합니다.`로 씁니다.
<!-- register:end -->

한국어로 생각하고, 읽는 사람이 한 번에 이해하는 표현을 선택합니다. 개발자가 읽는 글에서는 IT 용어를 영어 원어로 씁니다. 일반 독자가 읽는 글에서는 개발 용어를 풀어 쓰고 사전에 오른 외래어를 한글로 적습니다.
검사기 경고는 다시 읽어 볼 곳을 알려 줄 뿐입니다. 경고를 없애려고 자연스러운 표현을 변경하거나 원문에 없는 사실을 덧붙이지 않습니다.
검사기는 규칙 문서에 적힌 형태만 찾습니다. 그 외 번역투는 문장마다 영어로 되옮겨 보아 찾습니다. 낱말과 구조가 영어와 그대로 맞고 같은 뜻의 더 자연스러운 한국어 표현이 있으면 번역투입니다. `요청에 대한 응답`처럼 사전에 오른 정상 용법은 영어에서 왔더라도 번역투로 보지 않습니다. 다만, `~할 필요가 있다`처럼 업무 글에 더 알맞은 말이 있는 표현은 사전에 있어도 쓰지 않습니다. 검사기도 이런 표현을 경고로 알립니다.

답변은 첫 번째 명령으로, commit 메시지는 두 번째 명령으로, PR과 issue에 올리는 글은 세 번째 명령으로 검사합니다. 네 번째 명령은 규칙의 설명을, 다섯 번째 명령은 설치 상태를 보여 줍니다.

```sh
node .korean-style/scripts/check-korean.mjs --stdin
node .korean-style/scripts/check-korean.mjs --stdin --target commit --fix
node .korean-style/scripts/check-korean.mjs --stdin --target post
node .korean-style/scripts/check-korean.mjs --explain translationese
node .korean-style/scripts/doctor.mjs
```

이 도구의 repository에서는 위 경로에서 `.korean-style/`을 뺍니다.
규칙 값은 설치한 프로젝트의 `.korean-style/rules.md`에서 변경합니다. 이 파일이 없으면 기본 규칙을 사용하는 프로젝트입니다. 이때는 `.korean-style/docs/defaults.md`를 `.korean-style/rules.md`로 복사하고 `rules.md`를 수정합니다. `defaults.md`는 업데이트할 때 새 파일로 교체되므로 직접 수정하지 않습니다. 이 도구의 repository에서는 규칙 값을 `docs/rules.md`에서 변경합니다. 규칙 문서의 IT 용어 표를 수정하면 검사기가 잡는 표기가 달라집니다. 코드가 답변, commit 메시지, PR과 issue에 올리는 글에서 자동으로 변경하는 표기도 함께 달라집니다. Skill의 지시는 달라지지 않으므로 Claude가 IT 용어를 한글로 적게 하려면 프로젝트의 `CLAUDE.md`에 그렇게 하라고 적습니다.
규칙을 변경하면 그 규칙이 잡아야 할 문장과 통과시켜야 할 문장을 함께 확인합니다.
