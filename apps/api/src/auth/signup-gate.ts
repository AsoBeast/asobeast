import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env';
import type { AccountUser } from './auth.types';
import { EmailVerificationService } from './email-verification.service';
import { EntrySteps } from './entry-steps';
import {
  SignupRepeatLimiter,
  type GiveBack,
} from './rate-limit/signup-repeat.limiter';

const NOTHING_TO_GIVE_BACK: GiveBack = () => Promise.resolve();

@Injectable()
export class SignupGate {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly verification: EmailVerificationService,
    private readonly entrySteps: EntrySteps,
    private readonly repeats: SignupRepeatLimiter,
  ) {}

  async admit(visitor: string | null): Promise<GiveBack> {
    const limit = this.config.get('SIGNUPS_PER_VISITOR_PER_HOUR', {
      infer: true,
    });
    if (visitor === null || limit === 0 || !this.tellsVisitorsApart) {
      return NOTHING_TO_GIVE_BACK;
    }
    return this.repeats.claimSignup(visitor, limit);
  }

  async resendConfirmation(user: AccountUser): Promise<void> {
    const limited = this.entrySteps.stepFor(user) === 'confirm-email';
    if (limited) await this.repeats.assertConfirmationLeft(user.id);
    await this.verification.resend(user);
    if (limited) await this.repeats.recordConfirmation(user.id);
  }

  private get tellsVisitorsApart(): boolean {
    return (
      this.verification.required &&
      this.config.get('TRUST_PROXY', { infer: true }) > 0
    );
  }
}
