import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

it('finishes importing when the host captures listen before binding the HTTP server', async () => {
  const require = createRequire(import.meta.url);
  const script = `
    import assert from 'node:assert/strict';
    import http from 'node:http';
    const originalListen = http.Server.prototype.listen;
    let captured;
    // Vercel captures the first listen call and binds only after import resolves.
    http.Server.prototype.listen = function () {
      captured = this;
      http.Server.prototype.listen = originalListen;
      return this;
    };
    const deadline = setTimeout(() => {
      console.error('API module import is waiting for the intercepted listen callback');
      process.exit(2);
    }, 4000);
    await import(${JSON.stringify(new URL('./main.ts', import.meta.url).href)});
    clearTimeout(deadline);
    assert(captured, 'The host must capture the initialized HTTP server');
    await new Promise(resolve => captured.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + captured.address().port;
    const health = await fetch(origin + '/health');
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok', service: 'chess-coach-api' });
    const session = await fetch(origin + '/api/community/session');
    assert.equal(session.status, 503);
    captured.closeAllConnections();
    await new Promise(resolve => captured.close(resolve));
    console.log('hosted API startup: health=200; unconfigured accounts=503');
    process.exit(0);
  `;
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      '--import',
      pathToFileURL(require.resolve('tsx')).href,
      '--input-type=module',
      '--eval',
      script,
    ],
    {
      cwd: fileURLToPath(new URL('../../../', import.meta.url)),
      env: {
        ...process.env,
        TSX_TSCONFIG_PATH: fileURLToPath(
          new URL('../tsconfig.json', import.meta.url),
        ),
        NODE_ENV: 'test',
        DATABASE_URL: '',
        REDIS_URL: '',
        AI_ENABLED: 'false',
        API_HOST: '127.0.0.1',
        PORT: '0',
      },
      timeout: 10000,
      windowsHide: true,
    },
  );
  expect(stdout).toContain(
    'hosted API startup: health=200; unconfigured accounts=503',
  );
});
