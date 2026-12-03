import { Module } from '@nestjs/common';
import { Translator } from './translator';

@Module({ providers: [Translator], exports: [Translator] })
export class I18nModule {}
