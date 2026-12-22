import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntryStep } from '@asobeast/shared';
import type { Env } from '../config/env';
import type { AccountUser } from './auth.types';
import { EmailVerificationService } from './email-verification.service';
import { entryStepOf, signUpStanding } from './entry-step';

@Injectable()
export class EntrySteps {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly verification: EmailVerificationService,
  ) {}

  stepFor(user: AccountUser, now = new Date()): EntryStep | undefined {
    return entryStepOf({
      ...signUpStanding(
        this.config.get('BILLING_ENABLED', { infer: true }),
        user,
        now,
      ),
      verificationRequired: this.verification.required,
      emailVerified: user.emailVerifiedAt !== null,
    });
  }
}
