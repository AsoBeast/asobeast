import { Logger, Module } from '@nestjs/common';
import { Translator } from './translator';

const logger = new Logger(Translator.name);

@Module({
  providers: [
    {
      provide: Translator,
      useFactory: () => new Translator((message) => logger.error(message)),
    },
  ],
  exports: [Translator],
})
export class I18nModule {}
