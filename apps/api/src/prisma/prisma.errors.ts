export const STATEMENT_RETRY_AFTER_SECONDS = 30;

export class StatementTimeoutError extends Error {
  readonly retryAfterSeconds = STATEMENT_RETRY_AFTER_SECONDS;

  constructor(limitMs: number, options: { cause: unknown }) {
    super(
      `The database took too long to answer, so the request was stopped after ${limitMs / 1000} seconds. Try again in ${STATEMENT_RETRY_AFTER_SECONDS} seconds.`,
      options,
    );
    this.name = 'StatementTimeoutError';
  }
}

const BUSY_RETRY_AFTER_SECONDS = 10;

export class DatabaseBusyError extends Error {
  readonly retryAfterSeconds = BUSY_RETRY_AFTER_SECONDS;

  constructor(options: { cause: unknown }) {
    super(
      `The database is busy with other requests, so this one was not served. Try again in ${BUSY_RETRY_AFTER_SECONDS} seconds.`,
      options,
    );
    this.name = 'DatabaseBusyError';
  }
}

export const DATABASE_RETRY_AFTER_SECONDS = 5;

export class DatabaseUnreachableError extends Error {
  readonly retryAfterSeconds = DATABASE_RETRY_AFTER_SECONDS;

  constructor(options: { cause: unknown }) {
    super(
      `The database cannot be reached. Try again in ${DATABASE_RETRY_AFTER_SECONDS} seconds.`,
      options,
    );
    this.name = 'DatabaseUnreachableError';
  }
}
