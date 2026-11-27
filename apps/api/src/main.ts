import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.js';
import { json } from 'express';
import { loadEnvFile } from 'node:process';
try {
  loadEnvFile('../../.env');
} catch (error) {
  if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
    throw error;
}

const app = await NestFactory.create(AppModule, new ExpressAdapter(), {
  bodyParser: false,
});
app.use(json({ limit: '8kb', strict: true }));
app.useWebSocketAdapter(new IoAdapter(app));
app.enableShutdownHooks();
await app.init();
// Vercel captures listen() during import and binds the server afterward. Awaiting
// Nest's listen promise here would prevent that import from ever completing.
void app.listen(
  Number(process.env.PORT ?? 3001),
  process.env.API_HOST ?? '127.0.0.1',
);
