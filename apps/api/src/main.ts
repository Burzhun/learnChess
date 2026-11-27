import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.js';
import { json } from 'express';
import { loadEnvFile } from 'node:process';
import { COMMUNITY_SERVICE } from './community/controller';
import { CommunityHub } from './community/hub';
import { redisSettings } from './community/redis';
try {
  loadEnvFile('../../.env');
} catch (error) {
  if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
    throw error;
}

const app = await NestFactory.create(AppModule, { bodyParser: false });
app.use(json({ limit: '8kb', strict: true }));
app.enableShutdownHooks();
const community = app.get(COMMUNITY_SERVICE);
const hub = new CommunityHub(app.getHttpServer(), community, {
  redis: redisSettings(),
});
community.closeConnections = () => hub.close();
await hub.initialize();
await app.init();
// Vercel captures listen() during import and binds the server afterward. Awaiting
// Nest's listen promise here would prevent that import from ever completing.
void app.listen(
  Number(process.env.PORT ?? 3001),
  process.env.API_HOST ?? '127.0.0.1',
);
