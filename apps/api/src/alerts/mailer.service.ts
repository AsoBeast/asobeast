import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import type { OutgoingMail } from '../mail/outgoing-message';
import { SmtpAccount, type SmtpDkimSettings } from '../mail/smtp-account';
import { PrismaService } from '../prisma/prisma.service';

export const ACCOUNT_MAIL_CHANNEL = 'account';

export const ACCOUNT_MAIL_KINDS = [
  'verification',
  'recovery',
  'invitation',
  'alert-confirmation',
] as const;

export type AccountMailKind = (typeof ACCOUNT_MAIL_KINDS)[number];

export interface AccountMail extends OutgoingMail {
  kind: AccountMailKind;
  secrets?: readonly string[];
  signUp?: boolean;
}

const NO_TRANSPORT = 'Email alerts require SMTP configuration';

const RECORD_JUSTIFICATION =
  'an account email is attempted before the recipient has a workspace in scope';

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private readonly main: SmtpAccount;
  private readonly signUp: SmtpAccount;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
  ) {
    this.main = new SmtpAccount({
      host: config.get('SMTP_HOST', { infer: true }),
      port: config.get('SMTP_PORT', { infer: true }),
      secure: config.get('SMTP_SECURE', { infer: true }),
      user: config.get('SMTP_USER', { infer: true }),
      password: config.get('SMTP_PASSWORD', { infer: true }),
      from: config.get('SMTP_FROM', { infer: true }),
      dkim: dkimSettings(config),
    });
    this.signUp = new SmtpAccount({
      host: config.get('SIGNUP_SMTP_HOST', { infer: true }),
      port: config.get('SIGNUP_SMTP_PORT', { infer: true }),
      secure: config.get('SIGNUP_SMTP_SECURE', { infer: true }),
      user: config.get('SIGNUP_SMTP_USER', { infer: true }),
      password: config.get('SIGNUP_SMTP_PASSWORD', { infer: true }),
      from: config.get('SIGNUP_SMTP_FROM', { infer: true }),
    });
  }

  get enabled(): boolean {
    return this.main.enabled;
  }

  get origin(): string | null {
    return this.config.get('WEB_PUBLIC_URL', { infer: true }) ?? null;
  }

  async send(mail: OutgoingMail): Promise<void> {
    if (!this.enabled) {
      throw new Error(NO_TRANSPORT);
    }
    await this.main.send(mail);
  }

  async sendAccountMail(mail: AccountMail): Promise<void> {
    if (!this.enabled) {
      await this.record(mail, 'skipped', 'no smtp transport is configured');
      throw new Error(NO_TRANSPORT);
    }

    const account =
      mail.signUp && this.signUp.enabled ? this.signUp : this.main;
    try {
      await account.send(mail);
    } catch (error) {
      const detail = this.signUp.scrub(
        this.main.scrub(reason(error), mail.secrets),
      );
      await this.record(mail, 'failed', detail);
      throw sameKind(error, detail);
    }
    await this.record(mail, 'delivered', null);
  }

  private async record(
    mail: AccountMail,
    status: string,
    scrubbedDetail: string | null,
  ): Promise<void> {
    try {
      await this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
        RECORD_JUSTIFICATION,
        () =>
          this.prisma.alertDelivery.create({
            data: {
              channel: ACCOUNT_MAIL_CHANNEL,
              event: mail.kind,
              status,
              detail: scrubbedDetail,
              attempt: 1,
            },
          }),
      );
    } catch (error) {
      this.logger.warn('account mail delivery log failed', error);
    }
  }
}

function dkimSettings(
  config: ConfigService<Env, true>,
): SmtpDkimSettings | undefined {
  const domainName = config.get('SMTP_DKIM_DOMAIN', { infer: true });
  const keySelector = config.get('SMTP_DKIM_SELECTOR', { infer: true });
  const keyPath = config.get('SMTP_DKIM_PRIVATE_KEY_PATH', { infer: true });
  if (!domainName || !keySelector || !keyPath) return undefined;
  return { domainName, keySelector, keyPath };
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sameKind(error: unknown, detail: string): Error {
  return error instanceof ServiceUnavailableException
    ? new ServiceUnavailableException(detail)
    : new Error(detail);
}
