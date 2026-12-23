/* 글을 끝까지 출력하는 함수입니다. */
import { writeSync } from 'node:fs';

/*
 * 글을 모두 출력할 때까지 기다립니다. `fd`가 1이면 표준 출력, 2이면 표준 오류입니다.
 * `process.stdout.write` 직후에 `process.exit`을 호출하면 pipe의 크기(보통 64KB)를 넘는 출력은 뒷부분이 잘리고, 잘린 곳에 걸친 한글은 깨집니다.
 */
export function writeOut(text, fd = 1) {
  const bytes = Buffer.from(text, 'utf8');
  let at = 0;
  while (at < bytes.length) {
    try {
      at += writeSync(fd, bytes, at);
    } catch (error) {
      /* 읽는 쪽이 먼저 종료하면 남은 글은 출력하지 않습니다. */
      if (error.code === 'EPIPE') return;
      if (error.code !== 'EAGAIN') throw error;
      /* Pipe가 가득 찼으므로 5ms 뒤에 다시 씁니다. */
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
}
