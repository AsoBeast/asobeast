import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { KeywordLoadGate } from './keyword-load.gate';
import { KeywordLoadInterceptor } from './keyword-load.interceptor';
import { KeywordTurns } from './keyword-turns.service';

@Module({
  providers: [
    KeywordLoadGate,
    KeywordTurns,
    { provide: APP_INTERCEPTOR, useClass: KeywordLoadInterceptor },
  ],
  exports: [KeywordTurns],
})
export class KeywordLoadModule {}
