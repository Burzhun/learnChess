import { cp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const web = new URL('../apps/web/', import.meta.url);
const standalone = new URL('.next/standalone/apps/web/', web);
await cp(new URL('public/', web), new URL('public/', standalone), {
  recursive: true,
});
await cp(new URL('.next/static/', web), new URL('.next/static/', standalone), {
  recursive: true,
});
const argument = (name, fallback) => {
  const at = process.argv.indexOf(name);
  return at >= 0 ? (process.argv[at + 1] ?? fallback) : fallback;
};
const child = spawn(
  process.execPath,
  [fileURLToPath(new URL('server.js', standalone))],
  {
    stdio: 'inherit',
    windowsHide: true,
    env: {
      ...process.env,
      PORT: argument('--port', process.env.PORT ?? '3000'),
      HOSTNAME: argument('--hostname', '127.0.0.1'),
    },
  },
);
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
