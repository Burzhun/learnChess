import 'reflect-metadata';
import { Controller, Get, Module } from '@nestjs/common';
import { healthSchema } from '@chess-coach/contracts';
import { AI_SERVICE, AiController } from './ai/controller';
import { aiConfig } from './ai/config';
import { OpenAiCompatibleProvider } from './ai/provider';
import { AiService } from './ai/service';
import { AiStore } from './ai/store';
import { COMMUNITY_SERVICE, CommunityController } from './community/controller';
import { CommunityService } from './community/service';
import { CommunityStore } from './community/store';
import { databaseOptions } from './database';
import {
  CommunityGateway,
  COMMUNITY_GATEWAY_OPTIONS,
} from './community/gateway';
import { redisSettings } from './community/redis';

@Controller()
export class HealthController {
  @Get('health')
  health() {
    return healthSchema.parse({ status: 'ok', service: 'chess-coach-api' });
  }
}

@Module({
  controllers: [HealthController, AiController, CommunityController],
  providers: [
    CommunityGateway,
    {
      provide: COMMUNITY_GATEWAY_OPTIONS,
      useFactory: () => ({ redis: redisSettings() }),
    },
    {
      provide: COMMUNITY_SERVICE,
      useFactory: async () => {
        try {
          return new CommunityService(
            await CommunityStore.open(
              process.env.DATABASE_URL ?? '',
              databaseOptions(),
            ),
          );
        } catch {
          return new CommunityService(null);
        }
      },
    },
    {
      provide: AI_SERVICE,
      useFactory: async () => {
        const config = aiConfig();
        let store: AiStore | null = null;
        try {
          store = await AiStore.open(config.database, databaseOptions());
        } catch {
          config.enabled = false;
        }
        return new AiService(
          config,
          store,
          new OpenAiCompatibleProvider(config),
        );
      },
    },
  ],
})
export class AppModule {}
