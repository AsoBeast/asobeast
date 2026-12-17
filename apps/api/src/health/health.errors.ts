import type { HealthStatus } from '@asobeast/shared';
import { DATABASE_RETRY_AFTER_SECONDS } from '../prisma/prisma.errors';

export type DatabaseOutage = 'unreachable' | 'slow';

const OUTAGE_SENTENCES: Record<DatabaseOutage, string> = {
  unreachable: 'The database cannot be reached.',
  slow: 'The database did not answer in time.',
};

export class DatabaseUnavailableError extends Error {
  readonly retryAfterSeconds = DATABASE_RETRY_AFTER_SECONDS;

  constructor(
    readonly health: HealthStatus,
    outage: DatabaseOutage,
  ) {
    super(
      `${OUTAGE_SENTENCES[outage]} Try again in ${DATABASE_RETRY_AFTER_SECONDS} seconds.`,
    );
    this.name = 'DatabaseUnavailableError';
  }
}
