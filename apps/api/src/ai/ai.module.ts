import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env';
import { AiController } from './ai.controller';
import { AiGateway } from './ai-gateway.service';
import {
  AI_CLIENT_RESOLVER,
  AiClientResolver,
  createOpenAiClient,
} from './openai.client';

@Module({
  controllers: [AiController],
  providers: [
    {
      provide: AI_CLIENT_RESOLVER,
      useFactory:
        (config: ConfigService<Env, true>): AiClientResolver =>
        () =>
          createOpenAiClient(config),
      inject: [ConfigService],
    },
    AiGateway,
  ],
  exports: [AiGateway],
})
export class AiModule {}
