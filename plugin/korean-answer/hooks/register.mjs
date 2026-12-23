/* 답변을 화면에 표시하기 전에 확인하는 Claude Code mod입니다. 규칙은 `answer.mjs`가 규칙 문서에서 읽습니다. */

/* 설치한 프로젝트에 있는 `answer.mjs`의 경로입니다. */
const INSTALLED_SCRIPT = '.korean-style/scripts/answer.mjs';

/* 이 plugin의 directory에서 `answer.mjs`까지의 경로입니다. 첫 경로는 설치한 곳에서 쓰고 나머지는 이 도구의 repository에서 씁니다. `beside`에 적은 파일이 없으면 다른 프로젝트의 파일일 수 있으므로 실행하지 않습니다. */
const SCRIPTS = [
  { path: `../../../${INSTALLED_SCRIPT}` },
  { path: '../../../scripts/answer.mjs', beside: '../../../plugin/korean-answer/hooks/register.mjs' },
  { path: '../../scripts/answer.mjs', beside: '../../plugin/korean-answer/hooks/register.mjs' },
];

/* Claude가 수정한 글을 이 시간 동안만 기다립니다. */
const REWRITE_LIMIT_MS = 45_000;

/* 사용자가 말투를 정했는지 확인할 때 보는 이전 요청의 수입니다. */
const EARLIER_REQUESTS = 4;

/* `request`는 이번 요청의 글이고 `answered`는 그 요청에 답을 마쳤으면 true입니다. `recent`는 이전 요청부터 이번 요청까지 이어 붙인 글입니다. `gate`는 규칙 문서의 `answer-gate` 값이며 요청마다 다시 읽습니다. */
const state = { script: undefined, request: '', recent: undefined, answered: true, gate: undefined };

/* 이 도구를 home directory와 프로젝트에 모두 설치하면 Claude Code는 home directory의 mod만 load합니다. 이때도 프로젝트의 규칙을 적용하도록 프로젝트에 설치한 script를 먼저 찾습니다. */
async function findScript($) {
  const root = (await $.process.hookEnv()).CLAUDE_PROJECT_DIR;
  if (root && (await $.fs.exists(`${root}/${INSTALLED_SCRIPT}`))) return `${root}/${INSTALLED_SCRIPT}`;
  for (const { path, beside } of SCRIPTS) {
    const full = `${$.plugin.root}/${path}`;
    if ((await $.fs.exists(full)) && (beside === undefined || (await $.fs.exists(`${$.plugin.root}/${beside}`)))) return full;
  }
  return null;
}

/* Script를 실행하지 못하면 null을 돌려주고, 그때는 답변을 그대로 표시합니다. */
async function ask($, input) {
  try {
    state.script ??= await findScript($);
    if (state.script === null) return null;
    const { exitCode, stdout } = await $.process.run(['node', state.script], {
      env: await $.process.hookEnv(), stdin: JSON.stringify(input), timeoutMs: 10_000,
    });
    return exitCode === 0 ? JSON.parse(stdout) : null;
  } catch {
    return null;
  }
}

/* 확인을 끈 프로젝트와 script를 실행하지 못한 환경에서는 답변을 쓰는 대로 표시합니다. */
async function gateOf($) {
  state.gate ??= (await ask($, { action: 'gate' }))?.gate ?? 'off';
  return state.gate;
}

/* 이번 요청과 최근 요청입니다. Mod를 다시 load하면 `state.request`가 비어 있으므로 session의 메시지에서 마지막 요청을 찾습니다. */
async function requests($) {
  if (state.recent === undefined) {
    let earlier = [];
    try {
      earlier = (await $.session.messages()).filter((row) => row.role === 'user' && row.text.trim() !== '').map((row) => row.text);
    } catch {
      /* Session의 메시지를 읽지 못하면 이번 요청만 봅니다. */
    }
    if (state.request === '') state.request = earlier.at(-1) ?? '';
    state.recent = [...earlier.slice(-EARLIER_REQUESTS), state.request].join('\n');
  }
  return { request: state.request, recent: state.recent };
}

/* 검사기가 문제를 찾으면 같은 대화를 이어받은 Claude에게 그 부분을 수정하게 합니다. 수정하지 못하면 초안을 돌려줍니다. */
async function rewrite($, draft, prompt, asked) {
  const stop = new AbortController();
  const timer = $.clock.after(REWRITE_LIMIT_MS, () => stop.abort());
  $.ui.status('답변의 표현을 수정하는 중');
  try {
    const reply = await $.model.fork({ prompt, effort: 'low' }, { signal: stop.signal });
    if (!reply.isAnswered) return draft;
    const checked = await ask($, { action: 'accept', draft, reply: reply.text, ...asked });
    return typeof checked?.text === 'string' ? checked.text : draft;
  } catch {
    return draft;
  } finally {
    timer.cancel();
    $.ui.status(undefined);
  }
}

/* 표시할 글을 돌려줍니다. `before`는 같은 답변에서 이미 표시한 앞부분입니다. `final`이 false이면 `text`를 작업 중에 쓴 진행 보고로 봅니다. */
async function shown($, text, before, final) {
  if (!/[가-힣]/u.test(text)) return text;
  const asked = await requests($);
  const prepared = await ask($, { action: 'prepare', text, before, final, ...asked });
  if (typeof prepared?.text !== 'string') return text;
  return prepared.prompt ? rewrite($, prepared.text, prepared.prompt, asked) : prepared.text;
}

/* 지금까지 받은 글에서 마지막으로 완성된 문단이 끝나는 위치입니다. 코드 블록 안의 빈 줄에서는 나누지 않습니다. */
export function paragraphsEnd(text) {
  let fence = null;
  let at = 0;
  let end = 0;
  for (const line of text.split('\n').slice(0, -1)) {
    at += line.length + 1;
    const [, mark, rest] = /^\s*(`{3,}|~{3,})(.*)$/u.exec(line) ?? [];
    if (fence !== null) {
      if (mark !== undefined && mark[0] === fence[0] && mark.length >= fence.length && rest.trim() === '') fence = null;
    } else if (mark !== undefined && !(mark[0] === '`' && rest.includes('`'))) {
      fence = mark;
    } else if (line.trim() === '') {
      end = at;
    }
  }
  return end;
}

export const register = (on) => {
  on('prompt.submit', ($, e, next) => {
    if (e.isMeta !== true) {
      state.request = state.answered ? e.text : `${state.request}\n${e.text}`;
      state.answered = false;
      state.recent = undefined;
      state.gate = undefined;
    }
    return next(e);
  });

  on('turn.complete', ($, e, next) => {
    state.answered = true;
    return next(e);
  });

  on('turn.step', async function* ($, e, next) {
    /* Subagent의 답변은 사용자에게 바로 보이지 않으므로 확인하지 않습니다. */
    if (e.agentId !== undefined) return yield* next(e);
    const gate = gateOf($);
    /* `held`는 아직 표시하지 않은 글과 그 뒤에 온 조각이고 `before`는 이미 표시한 앞부분입니다. */
    let held = null;
    let before = '';
    async function* release(end, final) {
      const { chunk, text, after } = held;
      const part = text.slice(0, end);
      held = end < text.length ? { chunk, text: text.slice(end), after: [] } : null;
      const result = await shown($, part, before, final);
      before += part;
      if (result !== '') yield { ...chunk, text: result };
      yield* after;
    }
    for await (const chunk of next(e)) {
      if ((await gate) === 'off') {
        yield chunk;
        continue;
      }
      if (chunk.kind === 'text') {
        if (held !== null && held.chunk.index !== chunk.index) yield* release(held.text.length, true);
        held = held === null ? { chunk, text: chunk.text, after: [] } : { ...held, text: held.text + chunk.text };
        const end = paragraphsEnd(held.text);
        if (end > 0) yield* release(end, true);
        continue;
      }
      if (held !== null && chunk.kind !== 'tool' && chunk.kind !== 'stop') {
        held.after.push(chunk);
        continue;
      }
      if (held !== null) yield* release(held.text.length, chunk.kind === 'stop' && chunk.stopReason === 'end_turn');
      yield chunk;
    }
    if (held !== null) yield* release(held.text.length, false);
  });
};
