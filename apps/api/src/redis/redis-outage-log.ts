import { Logger } from '@nestjs/common';

export const OUTAGE_WARN_INTERVAL_MS = 30_000;

export const codeOf = (error: Error): string | undefined =>
  'code' in error && typeof error.code === 'string' ? error.code : undefined;

export const reasonOf = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error);
  return error.message || codeOf(error) || error.name;
};

class LogWindow {
  private lastOpenedAt = 0;

  opens(): boolean {
    const now = Date.now();
    if (now - this.lastOpenedAt < OUTAGE_WARN_INTERVAL_MS) return false;
    this.lastOpenedAt = now;
    return true;
  }
}

export class RedisOutageLog {
  private readonly logger = new Logger(RedisOutageLog.name);
  private readonly unreachable = new LogWindow();
  private readonly refusedWrites = new LogWindow();

  report(error: unknown): void {
    if (!this.unreachable.opens()) return;
    this.logger.warn(
      `redis is unreachable, so queued work waits and request path reads and rate limits fail fast: ${reasonOf(error)}`,
    );
  }

  reportRefusedWrite(reply: string): void {
    if (!this.refusedWrites.opens()) return;
    this.logger.error(
      `redis refuses writes with ${reply}, so queued work waits and rate limits fail fast`,
    );
  }
}
