import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { User } from '@prisma/client';
import {
  SESSION_COOKIE,
  type AccountPlan,
  type ApiTokenScope,
  type ApiTokenCreated,
  type ApiTokenItem,
  type AuthStatus,
  type AuthUser,
  type Locale,
} from '@asobeast/shared';
import { SignUpLocale } from '../i18n/request-locale.decorator';
import { AccountPlanService } from './account-plan.service';
import { AccountPreferencesService } from './account-preferences.service';
import { AuthService } from './auth.service';
import type { AccountUser } from './auth.types';
import { DetectedTimeZones } from './detected-time-zones.service';
import { EmailVerificationService } from './email-verification.service';
import { PasswordResetService } from './password-reset.service';
import { AllowUnentitled } from './decorators/allow-unentitled.decorator';
import { CurrentSessionId } from './decorators/current-session-id.decorator';
import { CurrentTokenScope } from './decorators/current-token-scope.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { DetectedTimeZone } from './decorators/detected-time-zone.decorator';
import { Public } from './decorators/public.decorator';
import { SessionOnly } from './decorators/session-only.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { CreateTokenDto } from './dto/create-token.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RequestPasswordResetDto } from './dto/request-password-reset.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { SkipWorkspaceBudget } from './rate-limit/rate-class';
import { RetryAfterThrottlerGuard } from './rate-limit/retry-after-throttler.guard';
import { visitorAddressOf } from './rate-limit/visitor-address';
import { SignupGate } from './signup-gate';
import { TrialOffers } from './trial-offers';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly accountPlan: AccountPlanService,
    private readonly verification: EmailVerificationService,
    private readonly signupGate: SignupGate,
    private readonly reset: PasswordResetService,
    private readonly trialOffers: TrialOffers,
    private readonly preferences: AccountPreferencesService,
    private readonly detectedZones: DetectedTimeZones,
  ) {}

  @Post('register')
  @Public()
  @UseGuards(RetryAfterThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Register an account' })
  async register(
    @Req() req: Request,
    @Body() dto: RegisterDto,
    @SignUpLocale() locale: Locale | null,
    @DetectedTimeZone() detectedTimeZone: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUser> {
    const { user, token } = await this.auth.register(
      dto,
      { locale, detectedTimeZone },
      visitorAddressOf(req),
    );
    res.cookie(SESSION_COOKIE, token, this.auth.cookieOptions());
    return this.auth.toAuthUser(user);
  }

  @Post('login')
  @Public()
  @HttpCode(200)
  @UseGuards(RetryAfterThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Log in' })
  async login(
    @Body() dto: LoginDto,
    @DetectedTimeZone() detectedTimeZone: string | null,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUser> {
    const { user, token } = await this.auth.login(dto, detectedTimeZone);
    res.cookie(SESSION_COOKIE, token, this.auth.cookieOptions());
    return this.auth.toAuthUser(user);
  }

  @Post('logout')
  @AllowUnentitled()
  @SkipWorkspaceBudget()
  @HttpCode(204)
  @ApiOperation({ summary: 'Log out' })
  async logout(
    @CurrentSessionId() sessionId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.endSession(sessionId);
    res.clearCookie(SESSION_COOKIE, this.auth.clearCookieOptions());
  }

  @Get('me')
  @AllowUnentitled()
  @SkipWorkspaceBudget()
  @ApiOperation({ summary: 'Current authenticated user' })
  async me(
    @CurrentUser() user: AccountUser,
    @CurrentTokenScope() tokenScope: ApiTokenScope | undefined,
    @DetectedTimeZone() detectedTimeZone: string | null,
  ): Promise<AuthUser> {
    await this.detectedZones.remember(user, detectedTimeZone);
    return this.auth.toAuthUser(user, tokenScope);
  }

  @Get('plan')
  @AllowUnentitled()
  @SkipWorkspaceBudget()
  @ApiOperation({ summary: 'Workspace plan, limits and usage against them' })
  async plan(@CurrentUser() user: AccountUser): Promise<AccountPlan> {
    return this.accountPlan.describe(
      user.workspace,
      new Date(),
      await this.trialOffers.offerFor(user),
    );
  }

  @Post('verify')
  @Public()
  @HttpCode(200)
  @UseGuards(RetryAfterThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Confirm an email address' })
  async verify(
    @Req() req: Request,
    @Body() dto: VerifyEmailDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUser> {
    const cookies = req.cookies as Record<string, string> | undefined;
    const signedIn = await this.auth.resolveSessionUser(
      cookies?.[SESSION_COOKIE],
    );
    const user = await this.verification.claim(dto.token, signedIn);
    if (signedIn !== null) {
      res.cookie(
        SESSION_COOKIE,
        await this.auth.openSession(user),
        this.auth.cookieOptions(),
      );
    }
    return this.auth.toAuthUser(user);
  }

  @Post('verify/resend')
  @AllowUnentitled()
  @HttpCode(204)
  @UseGuards(RetryAfterThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Send a fresh confirmation link to this account' })
  resendVerification(@CurrentUser() user: AccountUser): Promise<void> {
    return this.signupGate.resendConfirmation(user);
  }

  @Post('password')
  @AllowUnentitled()
  @SkipWorkspaceBudget()
  @SessionOnly()
  @HttpCode(200)
  @UseGuards(RetryAfterThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Change password and reset other sessions' })
  async changePassword(
    @CurrentUser() user: User,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthUser> {
    const { user: updated, token } = await this.auth.changePassword(user, dto);
    res.cookie(SESSION_COOKIE, token, this.auth.cookieOptions());
    return this.auth.toAuthUser(updated);
  }

  @Patch('me/preferences')
  @AllowUnentitled()
  @SessionOnly()
  @HttpCode(200)
  @UseGuards(RetryAfterThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Change your time zone and clock format' })
  async updatePreferences(
    @CurrentUser() user: AccountUser,
    @Body() dto: UpdatePreferencesDto,
  ): Promise<AuthUser> {
    return this.auth.toAuthUser(await this.preferences.update(user, dto));
  }

  @Post('password/forgot')
  @Public()
  @HttpCode(204)
  @UseGuards(RetryAfterThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Email a recovery link to an account that exists' })
  requestPasswordReset(@Body() dto: RequestPasswordResetDto): Promise<void> {
    return this.reset.request(dto.email);
  }

  @Post('password/reset')
  @Public()
  @HttpCode(204)
  @UseGuards(RetryAfterThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Redeem a recovery link and end every session' })
  resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    return this.reset.redeem(dto.token, dto.password);
  }

  @Get('status')
  @Public()
  @ApiOperation({ summary: 'Public auth configuration and session state' })
  status(@Req() req: Request): Promise<AuthStatus> {
    const cookies = req.cookies as Record<string, string> | undefined;
    return this.auth.status(cookies?.[SESSION_COOKIE]);
  }

  @Get('tokens')
  @SkipWorkspaceBudget()
  @ApiOperation({ summary: 'List personal api tokens' })
  listTokens(@CurrentUser() user: User): Promise<ApiTokenItem[]> {
    return this.auth.listTokens(user);
  }

  @Post('tokens')
  @SessionOnly()
  @UseGuards(RetryAfterThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a personal api token' })
  createToken(
    @CurrentUser() user: User,
    @Body() dto: CreateTokenDto,
  ): Promise<ApiTokenCreated> {
    return this.auth.createToken(user, dto);
  }

  @Delete('tokens/:id')
  @AllowUnentitled()
  @SkipWorkspaceBudget()
  @SessionOnly()
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke a personal api token' })
  revokeToken(
    @CurrentUser() user: User,
    @Param('id') id: string,
  ): Promise<void> {
    return this.auth.revokeToken(user, id);
  }
}
