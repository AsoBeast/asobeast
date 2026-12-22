import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ServiceUnavailableException } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import { REDACTED, scrubText } from '../common/logging/log-redaction';
import {
  DKIM_SIGNED_HEADERS,
  outgoingMessage,
  type OutgoingMail,
} from './outgoing-message';

const SMTP_WAITS = {
  connectionTimeout: 20_000,
  greetingTimeout: 10_000,
  socketTimeout: 45_000,
};

const DETAIL_MAX = 500;

export interface SmtpDkimSettings {
  domainName: string;
  keySelector: string;
  keyPath: string;
}

export interface SmtpAccountSettings {
  host?: string;
  port: number;
  secure: boolean;
  user?: string;
  password?: string;
  from?: string;
  dkim?: SmtpDkimSettings;
}

type Connection = Pick<Transporter, 'verify' | 'sendMail'>;

export class SmtpAccount {
  private connection: Connection | null = null;
  private verified: Promise<void> | null = null;

  constructor(
    private readonly settings: SmtpAccountSettings,
    private readonly connect: (
      options: SMTPTransport.Options,
    ) => Connection = createTransport,
  ) {}

  get enabled(): boolean {
    return Boolean(this.settings.host && this.settings.from);
  }

  async send(mail: OutgoingMail): Promise<void> {
    await this.ready();
    try {
      await this.transport().sendMail(
        outgoingMessage(this.settings.from, mail),
      );
    } catch (error) {
      throw new Error(this.scrub(reason(error)));
    }
  }

  scrub(detail: string, secrets: readonly string[] = []): string {
    const { password } = this.settings;
    const withoutPassword = password
      ? detail.split(password).join(REDACTED)
      : detail;
    return scrubText(withoutPassword, secrets).slice(0, DETAIL_MAX);
  }

  private ready(): Promise<void> {
    this.verified ??= this.transport()
      .verify()
      .then(() => undefined)
      .catch((error: unknown) => {
        this.verified = null;
        throw new ServiceUnavailableException(
          this.scrub(
            `The SMTP relay at ${this.settings.host}:${this.settings.port} would not accept a connection, so no email can be sent: ${reason(error)}`,
          ),
        );
      });
    return this.verified;
  }

  private transport(): Connection {
    const { host, port, secure, user, password, dkim } = this.settings;
    this.connection ??= this.connect({
      host,
      port,
      secure,
      auth: user ? { user, pass: password } : undefined,
      ...SMTP_WAITS,
      ...(dkim ? { dkim: signatureOf(dkim) } : {}),
    });
    return this.connection;
  }
}

function signatureOf({ domainName, keySelector, keyPath }: SmtpDkimSettings) {
  return {
    domainName,
    keySelector,
    privateKey: readFileSync(resolve(keyPath), 'utf8'),
    headerFieldNames: DKIM_SIGNED_HEADERS,
  };
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
