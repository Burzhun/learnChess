import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
const require = createRequire(import.meta.url);
const root = dirname(require.resolve('stockfish/package.json'));
const output = resolve('apps/web/public/engine');
await mkdir(output, { recursive: true });
for (const name of [
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
])
  await copyFile(resolve(root, 'bin', name), resolve(output, name));
await copyFile(resolve(root, 'Copying.txt'), resolve(output, 'COPYING.txt'));
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
if (pkg.version !== '19.0.1')
  throw new Error(
    'Stockfish version changed: review source and notices before distribution',
  );
console.log(
  'Prepared unmodified Stockfish 19.0.1 lite-single worker, WASM and GPL license.',
);
