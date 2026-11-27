import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const directory = await mkdtemp(join(tmpdir(), 'chess-e2e-'));
const child = spawn(
  process.execPath,
  process.argv.includes('--production')
    ? ['dist/main.js']
    : [require.resolve('tsx/cli'), 'src/main.ts'],
  {
    cwd: fileURLToPath(new URL('../apps/api/', import.meta.url)),
    stdio: 'inherit',
    windowsHide: true,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: '3001',
      API_HOST: '127.0.0.1',
      AI_ENABLED: 'false',
      AI_DATABASE: join(directory, 'ai.sqlite'),
      COMMUNITY_DATABASE: join(directory, 'community.sqlite'),
      WEB_ORIGINS: 'http://127.0.0.1:3000,http://127.0.0.1:3100',
    },
  },
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => child.kill('SIGTERM'));
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('exit', async (code) => {
  process.exitCode = code ?? 1;
  const target = resolve(directory);
  if (
    target.startsWith(resolve(tmpdir()) + '\\chess-e2e-') ||
    target.startsWith(resolve(tmpdir()) + '/chess-e2e-')
  )
    await rm(target, { recursive: true, force: true });
});
