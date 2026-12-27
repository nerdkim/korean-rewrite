#!/usr/bin/env node
/* Session을 시작할 때 프로젝트에 이 도구를 설치하거나 업데이트하는 hook입니다. 이 script는 프로젝트에 설치하지 않으며, SessionStart hook의 명령이 이 컴퓨터에 내려받아 둔 이 도구의 사본에서 실행합니다. */
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { INSTALLED_DIR, isEntryPoint, projectRoot, toolRoot } from '../lib/paths.mjs';
import { SESSION_START_SCRIPT, usesAutoUpdate } from '../lib/setup.mjs';
import { adoptFirstCopy, cacheDir, compareVersions, installedVersion, lastFailure, refresh, refreshDue, versionOf, withLock } from '../lib/update.mjs';
import { writeOut } from '../lib/output.mjs';

/* 같은 프로젝트를 여는 다른 session이 설치를 끝낼 때까지 기다리는 시간입니다. */
const INSTALL_WAIT = 5_000;

/* 설치된 버전이 사본의 버전보다 낮으면 사본의 파일을 설치하고 화면에 표시할 안내를 돌려줍니다. 설치할 필요가 없거나 다른 session의 설치가 제한 시간 내에 끝나지 않으면 빈 문자열을 돌려줍니다. */
async function update(root, tool) {
  const version = versionOf(tool);
  const outdated = () => compareVersions(installedVersion(root), version) < 0;
  if (!outdated()) return '';
  const { installFiles } = await import(pathToFileURL(join(tool, 'scripts', 'install.mjs')));
  const lock = join(root, INSTALLED_DIR, 'install.lock');
  /* 기다리는 동안 다른 session이 설치했을 수 있으므로 버전을 다시 확인합니다. */
  const ready = withLock(lock, () => outdated() && installFiles(root, { auto: true }), { wait: INSTALL_WAIT });
  return ready ? `korean-rewrite ${version} 버전을 설치했습니다.` : '';
}

async function main() {
  if (process.argv.includes('--refresh')) {
    refresh();
    return;
  }
  const root = projectRoot();
  const cache = cacheDir();
  const running = toolRoot();
  const tool = adoptFirstCopy(cache, running);
  if (tool === null) {
    const failure = lastFailure(cache);
    if (failure !== '' && usesAutoUpdate(root)) writeOut(JSON.stringify({ systemMessage: `korean-rewrite를 설치하지 못했습니다. ${failure}` }));
    return;
  }
  if (usesAutoUpdate(root)) {
    const output = {};
    try {
      const message = await update(root, tool);
      if (message !== '') output.systemMessage = message;
      /* 이번에 설치한 skill을 이 session에서 바로 쓸 수 있게 합니다. 이 session이 이 도구를 내려받는 동안 다른 session이 먼저 설치했을 때도 skill을 다시 읽어야 합니다. */
      if (message !== '' || tool !== running) output.hookSpecificOutput = { hookEventName: 'SessionStart', reloadSkills: true };
    } catch (error) {
      output.systemMessage = `korean-rewrite를 설치하지 못했습니다. ${error.message}`;
    }
    if (Object.keys(output).length > 0) writeOut(JSON.stringify(output));
  }
  /* 새 release는 background에서 확인하므로 session 시작이 늦어지지 않습니다. 내려받은 버전은 다음에 시작하는 session부터 설치합니다. */
  if (refreshDue(cache)) {
    spawn(process.execPath, [join(tool, SESSION_START_SCRIPT), '--refresh'], { cwd: cache, detached: true, stdio: 'ignore' }).unref();
  }
}

/* 직접 실행할 때만 동작합니다. */
if (isEntryPoint(import.meta.url)) {
  /* 업데이트에 실패해도 session은 그대로 시작해야 합니다. */
  main().catch(() => {});
}
