/* 평가 script가 함께 사용하는 함수입니다. */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/* 집계표에 쓰는 프로필 이름입니다. */
export const PROFILE_LABELS = { baseline: '이 도구가 없는 프로젝트', previous: '이전 버전을 설치한 프로젝트', installed: '이 도구를 설치한 프로젝트', legacy: '예전 output style을 둔 프로젝트' };

/* Claude Code를 실행하고 종료 상태와 출력을 돌려줍니다. */
export function runClaude(argv, { cwd, input, env }) {
  return new Promise((done, fail) => {
    const child = spawn('claude', argv, { cwd, env });
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
    const texts = { stdout: '', stderr: '' };
    for (const name of ['stdout', 'stderr']) child[name].setEncoding('utf8').on('data', (text) => { texts[name] += text; });
    child.on('error', (error) => { clearTimeout(timer); fail(error); });
    child.on('close', (status) => { clearTimeout(timer); done({ status, ...texts }); });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

/* 작업을 정해진 개수만큼 동시에 실행합니다. 하나라도 실패하면 남은 작업은 시작하지 않습니다. */
export async function inParallel(tasks, limit, work) {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < tasks.length) {
      const index = next;
      next += 1;
      try {
        await work(tasks[index], index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  const done = await Promise.allSettled(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  const error = done.find((result) => result.status === 'rejected');
  if (error !== undefined) throw error.reason;
}

/* 도구를 끄고 설정 파일을 읽지 않게 한 Claude Code로 model에게 글을 보내고, JSON으로 받은 답을 돌려줍니다. JSON으로 읽지 못하거나 `valid`가 거부한 답은 한 번만 다시 요청합니다. */
export async function askForJson(input, { model, system, valid }) {
  const cwd = join(tmpdir(), 'korean-style-judge');
  mkdirSync(cwd, { recursive: true });
  const env = { ...process.env, KOREAN_STYLE_REVIEWING: '1' };
  delete env.CLAUDE_PROJECT_DIR;
  const argv = ['-p', '--model', model, '--effort', 'low', '--system-prompt', system, '--tools', '', '--setting-sources', '',
    '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json'];
  let cost = 0;
  let last = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const call = await runClaude(argv, { cwd, input, env });
    if (call.status !== 0) throw new Error(call.stderr || call.stdout);
    const outer = JSON.parse(call.stdout);
    cost += outer.total_cost_usd ?? 0;
    last = String(outer.result ?? '');
    try {
      const value = JSON.parse(last.slice(last.indexOf('{'), last.lastIndexOf('}') + 1));
      if (valid(value)) return { value, cost };
    } catch {
      /* 형식이 맞지 않는 답은 다시 요청합니다. */
    }
  }
  throw new Error(`Model이 두 번 모두 정해진 JSON 형식으로 답하지 않았습니다: ${last.slice(0, 300)}`);
}
