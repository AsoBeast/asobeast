import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env';
import { EmailVerificationService } from './email-verification.service';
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

  private get tellsVisitorsApart(): boolean {
    return (
      this.verification.required &&
      this.config.get('TRUST_PROXY', { infer: true }) > 0
    );
  }
}
