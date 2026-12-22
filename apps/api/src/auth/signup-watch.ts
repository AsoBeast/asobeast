import { Injectable, Logger } from '@nestjs/common';
import { ErrorTracking } from '../observability/error-tracking.service';
import { FailFastRedis } from '../redis/fail-fast-redis';
import { windowKey } from './rate-limit/window';

const HOUR_SECONDS = 60 * 60;

export class SignupLimitRefusedError extends Error {
  constructor() {
    super(
      'A sign up was refused because one visitor reached SIGNUPS_PER_VISITOR_PER_HOUR. If this was a real person, check that TRUST_PROXY names every proxy in front of the web app and the API.',
    );
    this.name = 'SignupLimitRefusedError';
  }
}

export class SignupMailFailedError extends Error {
  constructor() {
    super(
      'A confirmation email could not be sent at sign up. The account exists and has to ask for a new link. Check the mail provider and its allowance.',
    );
    this.name = 'SignupMailFailedError';
  }
}

@Injectable()
export class SignupWatch {
  private readonly logger = new Logger(SignupWatch.name);

  constructor(
    private readonly redis: FailFastRedis,
    private readonly tracking: ErrorTracking,
  ) {}

  limitRefused(now = new Date()): Promise<void> {
    return this.reportOnceAnHour(
      'limit-refused',
      new SignupLimitRefusedError(),
      now,
    );
  }

  mailFailed(now = new Date()): Promise<void> {
    return this.reportOnceAnHour(
      'mail-failed',
      new SignupMailFailedError(),
      now,
    );
  }

  private async reportOnceAnHour(
    report: string,
    error: Error,
    now: Date,
  ): Promise<void> {
    const key = windowKey('signup', 'report', report, HOUR_SECONDS, now);
    try {
      const first = await this.redis.run((client) =>
        client.set(key, '1', 'EX', HOUR_SECONDS, 'NX'),
      );
      if (first === null) return;
      this.logger.error(error.message);
      this.tracking.capture(error);
    } catch {
      return;
    }
  }
}
