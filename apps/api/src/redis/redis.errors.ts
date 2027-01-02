export class RedisUnavailableError extends Error {
  constructor(
    readonly retryAfterSeconds: number,
    reason = 'Redis cannot be reached',
  ) {
    super(
      `This action is temporarily unavailable because ${reason}. Try again in ${retryAfterSeconds} seconds.`,
    );
    this.name = 'RedisUnavailableError';
  }
}
