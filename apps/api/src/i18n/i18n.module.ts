import { Logger, Module } from '@nestjs/common';
import { ErrorTracking } from '../observability/error-tracking.service';
import {
  failureLine,
  failureSummary,
  MissingMessageError,
  translator,
  Translator,
  type ReportFailure,
} from './translator';

const logger = new Logger(Translator.name);

export const reportThrough =
  (tracking: ErrorTracking): ReportFailure =>
  (failure) => {
    if (failure.error instanceof MissingMessageError) {
      logger.warn(failureSummary(failure));
      return;
    }
    logger.error(failureLine(failure), failure.error);
    tracking.capture(failure.error, { tags: { message: failure.message } });
  };

@Module({
  providers: [
    {
      provide: Translator,
      inject: [ErrorTracking],
      useFactory: (tracking: ErrorTracking) =>
        translator.reportTo(reportThrough(tracking)),
    },
  ],
  exports: [Translator],
})
export class I18nModule {}
