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
    {
      provide: COMMUNITY_SERVICE,
      useFactory: () => {
        try {
          return new CommunityService(
            new CommunityStore(
              process.env.COMMUNITY_DATABASE ?? 'data/community.sqlite',
            ),
          );
        } catch {
          return new CommunityService(null);
        }
      },
    },
    {
      provide: AI_SERVICE,
      useFactory: () => {
        const config = aiConfig();
        let store: AiStore;
        try {
          store = new AiStore(config.database);
        } catch {
          config.enabled = false;
          store = new AiStore(':memory:');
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
