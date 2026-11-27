import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const children = [
  spawn(
    process.execPath,
    [
      fileURLToPath(new URL('./dev.mjs', import.meta.url)),
      ...process.argv.slice(2),
    ],
    { stdio: 'inherit', windowsHide: true },
  ),
  spawn(process.execPath, [require.resolve('tsx/cli'), 'src/main.ts'], {
    cwd: fileURLToPath(new URL('../apps/api/', import.meta.url)),
    stdio: 'inherit',
    windowsHide: true,
  }),
];
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);
for (const child of children) {
  child.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
    stop();
  });
  child.on('exit', (code) => {
    if (!stopping) process.exitCode = code ?? 1;
    stop();
  });
}
