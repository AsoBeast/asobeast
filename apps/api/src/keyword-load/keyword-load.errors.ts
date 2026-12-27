const BUSY_RETRY_AFTER_SECONDS = 5;

export class KeywordLoadBusyError extends Error {
  readonly retryAfterSeconds = BUSY_RETRY_AFTER_SECONDS;

  constructor() {
    super(
      `The server is busy with other requests, so this one was not served. Try again in ${BUSY_RETRY_AFTER_SECONDS} seconds.`,
    );
    this.name = 'KeywordLoadBusyError';
  }
}
