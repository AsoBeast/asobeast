import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { Env } from '../config/env';
import { AccountPlanService } from './account-plan.service';
import { AccountPreferencesService } from './account-preferences.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ApiTokenStore } from './api-token-store';
import { SessionStore } from './session-store';
import { CredentialResolver } from './credential-resolver';
import { WorkspaceTeamController } from './workspace-team.controller';
import { WorkspaceTeamService } from './workspace-team.service';
import { EmailVerificationService } from './email-verification.service';
import { PasswordResetService } from './password-reset.service';
import { PublicWebUrl } from './public-web-url';
import { RecoveryMailer } from './recovery-mailer';
import { VerificationMailer } from './verification-mailer';
import { AiModule } from '../ai/ai.module';
import { AlertsModule } from '../alerts/alerts.module';
import { RateLimitModule } from './rate-limit/rate-limit.module';
import { DetectedTimeZones } from './detected-time-zones.service';
import { DailyCapacity } from '../jobs/daily-capacity.service';
import { SignupCapacityGate } from './signup-capacity.gate';
import { SignupGate } from './signup-gate';
import { SignupWatch } from './signup-watch';
import { TrialClaimBackfill } from './trial-claim-backfill';
import { TrialClaims } from './trial-claims';
import { TrialOffers } from './trial-offers';
import { EntrySteps } from './entry-steps';

@Module({
  imports: [
    AiModule,
    AlertsModule,
    RateLimitModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('AUTH_SECRET', { infer: true }),
        signOptions: {
          expiresIn: `${config.get('AUTH_SESSION_DAYS', { infer: true })}d`,
        },
      }),
    }),
  ],
  controllers: [AuthController, WorkspaceTeamController],
  providers: [
    AuthService,
    CredentialResolver,
    AccountPlanService,
    AccountPreferencesService,
    DetectedTimeZones,
    WorkspaceTeamService,
    EmailVerificationService,
    TrialClaims,
    TrialOffers,
    EntrySteps,
    TrialClaimBackfill,
    PasswordResetService,
    SessionStore,
    ApiTokenStore,
    PublicWebUrl,
    VerificationMailer,
    RecoveryMailer,
    SignupCapacityGate,
    SignupGate,
    SignupWatch,
    DailyCapacity,
  ],
  exports: [
    AuthService,
    CredentialResolver,
    SignupCapacityGate,
    TrialClaims,
    TrialOffers,
    EntrySteps,
  ],
})
export class AuthModule {}
