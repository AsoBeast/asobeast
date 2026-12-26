import { Module } from '@nestjs/common';
import { AdminAiController } from './admin-ai.controller';
import { AiController } from './ai.controller';
import { AiGateway } from './ai-gateway.service';
import { AiSettingsService } from './ai-settings.service';
import { AI_CLIENT_RESOLVER, AiClientResolver } from './openai.client';

@Module({
  controllers: [AiController, AdminAiController],
  providers: [
    AiSettingsService,
    {
      provide: AI_CLIENT_RESOLVER,
      useFactory:
        (settings: AiSettingsService): AiClientResolver =>
        () =>
          settings.resolveClient(),
      inject: [AiSettingsService],
    },
    AiGateway,
  ],
  exports: [AiGateway],
})
export class AiModule {}
