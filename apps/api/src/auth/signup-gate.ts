import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env';
import type { AccountUser } from './auth.types';
import { EmailVerificationService } from './email-verification.service';
import { EntrySteps } from './entry-steps';
import { RequestThrottledError } from './rate-limit/rate-limit.errors';
import {
  SignupRepeatLimiter,
  type GiveBack,
} from './rate-limit/signup-repeat.limiter';
import { SignupWatch } from './signup-watch';

const NOTHING_TO_GIVE_BACK: GiveBack = () => Promise.resolve();

@Injectable()
export class SignupGate {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly verification: EmailVerificationService,
    private readonly entrySteps: EntrySteps,
    private readonly repeats: SignupRepeatLimiter,
    private readonly watch: SignupWatch,
  ) {}

  async admit(visitor: string | null): Promise<GiveBack> {
    const limit = this.config.get('SIGNUPS_PER_VISITOR_PER_HOUR', {
      infer: true,
    });
    if (visitor === null || limit === 0 || !this.tellsVisitorsApart) {
      return NOTHING_TO_GIVE_BACK;
    }
    try {
      return await this.repeats.claimSignup(visitor, limit);
    } catch (error) {
      if (error instanceof RequestThrottledError) {
        await this.watch.limitRefused();
      }
      throw error;
    }
  }

  async resendConfirmation(user: AccountUser): Promise<void> {
    const giveBack =
      this.entrySteps.stepFor(user) === 'confirm-email'
        ? await this.repeats.claimConfirmation(user.id)
        : NOTHING_TO_GIVE_BACK;
    try {
      await this.verification.resend(user);
    } catch (error) {
      await giveBack();
      throw error;
    }
  }

  private get tellsVisitorsApart(): boolean {
    return (
      this.verification.required &&
      this.config.get('TRUST_PROXY', { infer: true }) > 0
    );
  }
}
