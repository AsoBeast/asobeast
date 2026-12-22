import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { DKIM_SIGNED_HEADERS } from '../mail/outgoing-message';
import { MailerService } from './mailer.service';

const sendMail = jest.fn();
const verify = jest.fn();
const createTransport = jest.fn(() => ({ sendMail, verify }));

jest.mock('nodemailer', () => ({
  createTransport: (...args: unknown[]) => createTransport(...args),
}));

type Values = Partial<Record<keyof Env, unknown>>;

const buildConfig = (values: Values): ConfigService<Env, true> =>
  ({
    get: jest.fn((key: keyof Env) => values[key]),
  }) as unknown as ConfigService<Env, true>;

describe('MailerService', () => {
  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue(undefined);
    verify.mockReset().mockResolvedValue(true);
    createTransport.mockClear();
  });

  it('is disabled without SMTP_HOST and SMTP_FROM', () => {
    const mailer = new MailerService(buildConfig({}));
    expect(mailer.enabled).toBe(false);
  });

  it('is enabled once host and from are set', () => {
    const mailer = new MailerService(
      buildConfig({ SMTP_HOST: 'localhost', SMTP_FROM: 'a@b.c' }),
    );
    expect(mailer.enabled).toBe(true);
  });

  it('hands templates the web origin only when it is configured', () => {
    expect(new MailerService(buildConfig({})).origin).toBeNull();
    expect(
      new MailerService(
        buildConfig({ WEB_PUBLIC_URL: 'https://aso.example.com' }),
      ).origin,
    ).toBe('https://aso.example.com');
  });

  it('signs every message with dkim when the key is configured', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'mailer-dkim-'));
    const keyPath = join(directory, 'dkim-private.pem');
    writeFileSync(keyPath, 'private key');
    const mailer = new MailerService(
      buildConfig({
        SMTP_HOST: 'localhost',
        SMTP_FROM: 'alerts@mail.example.com',
        SMTP_DKIM_DOMAIN: 'mail.example.com',
        SMTP_DKIM_SELECTOR: 'asobeast',
        SMTP_DKIM_PRIVATE_KEY_PATH: keyPath,
      }),
    );

    await mailer.send({
      to: 'to@x.c',
      subject: 's',
      text: 't',
      html: '<p>t</p>',
    });
    rmSync(directory, { recursive: true, force: true });

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        dkim: {
          domainName: 'mail.example.com',
          keySelector: 'asobeast',
          privateKey: 'private key',
          headerFieldNames: DKIM_SIGNED_HEADERS,
        },
      }),
    );
  });

  it('throws a descriptive error when disabled', async () => {
    const mailer = new MailerService(buildConfig({ SMTP_HOST: 'localhost' }));
    await expect(
      mailer.send({
        to: 'to@x.c',
        subject: 'Hi',
        text: 'body',
        html: '<p>body</p>',
      }),
    ).rejects.toThrow('Email alerts require SMTP configuration');
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('gives up on a relay that stops answering', async () => {
    const mailer = new MailerService(
      buildConfig({ SMTP_HOST: 'localhost', SMTP_FROM: 'alerts@x.c' }),
    );

    await mailer.send({
      to: 'to@x.c',
      subject: 'Subject',
      text: 'text',
      html: '<p>text</p>',
    });

    const [[options]] = createTransport.mock.calls as unknown as [
      [
        {
          connectionTimeout: number;
          greetingTimeout: number;
          socketTimeout: number;
        },
      ],
    ];
    expect(options).toMatchObject({
      connectionTimeout: 20_000,
      greetingTimeout: 10_000,
      socketTimeout: 45_000,
    });
  });

  it('sends through a lazily created singleton transport', async () => {
    const mailer = new MailerService(
      buildConfig({
        SMTP_HOST: 'localhost',
        SMTP_PORT: 587,
        SMTP_SECURE: false,
        SMTP_USER: 'user',
        SMTP_PASSWORD: 'pass',
        SMTP_FROM: 'alerts@x.c',
      }),
    );

    await mailer.send({
      to: 'to@x.c',
      subject: 'Subject',
      text: 'text',
      html: '<p>text</p>',
    });
    await mailer.send({
      to: 'to2@x.c',
      subject: 'Subject2',
      text: 'text2',
      html: '<p>text2</p>',
    });

    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledWith({
      host: 'localhost',
      port: 587,
      secure: false,
      auth: { user: 'user', pass: 'pass' },
      connectionTimeout: 20_000,
      greetingTimeout: 10_000,
      socketTimeout: 45_000,
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: 'alerts@x.c',
      to: 'to@x.c',
      subject: 'Subject',
      text: 'text',
      html: '<p>text</p>',
      headers: {
        'Auto-Submitted': 'auto-generated',
        'X-Auto-Response-Suppress': 'All',
      },
    });
  });

  it('propagates transport errors so callers can retry', async () => {
    sendMail.mockRejectedValue(new Error('smtp down'));
    const mailer = new MailerService(
      buildConfig({ SMTP_HOST: 'localhost', SMTP_FROM: 'alerts@x.c' }),
    );
    await expect(
      mailer.send({ to: 'to@x.c', subject: 's', text: 't', html: '<p>t</p>' }),
    ).rejects.toThrow('smtp down');
  });
});

describe('MailerService recording an account email', () => {
  const create = jest.fn<
    Promise<unknown>,
    [{ data: Record<string, unknown> }]
  >();
  const prisma = {
    alertDelivery: { create },
  } as unknown as PrismaService;
  const crossTenant = {
    becauseThisWorkIsNotOwnedByOneWorkspace: (
      _justification: string,
      work: () => Promise<unknown>,
    ) => work(),
  } as unknown as CrossTenantAccess;

  const CONFIGURED = {
    SMTP_HOST: 'localhost',
    SMTP_PORT: 587,
    SMTP_SECURE: false,
    SMTP_USER: 'relay-user',
    SMTP_PASSWORD: 'relay-password-value',
    SMTP_FROM: 'asobeast <alerts@x.c>',
  };

  const build = (values: Values = CONFIGURED): MailerService =>
    new MailerService(buildConfig(values), prisma, crossTenant);

  const mail = (secrets: readonly string[] = []) => ({
    kind: 'recovery' as const,
    to: 'owner@example.com',
    subject: 'Reset your asobeast password',
    text: 'Choose a new password: https://app.example.com/reset-password?token=abc',
    html: '<p>Choose a new password.</p>',
    secrets,
  });

  const recorded = () => create.mock.calls[0][0].data;

  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue(undefined);
    verify.mockReset().mockResolvedValue(true);
    createTransport.mockClear();
    create.mockReset().mockResolvedValue({});
  });

  it('records a delivered account email', async () => {
    await build().sendAccountMail(mail());

    expect(recorded()).toMatchObject({
      channel: 'account',
      event: 'recovery',
      status: 'delivered',
      detail: null,
    });
  });

  it('records a failure and still lets the caller learn it failed', async () => {
    sendMail.mockRejectedValue(new Error('550 relay refused the sender'));

    await expect(build().sendAccountMail(mail())).rejects.toThrow(
      '550 relay refused the sender',
    );
    expect(recorded()).toMatchObject({
      channel: 'account',
      event: 'recovery',
      status: 'failed',
      detail: '550 relay refused the sender',
    });
  });

  it('records a message it never attempted as skipped, not as failed', async () => {
    await expect(build({}).sendAccountMail(mail())).rejects.toThrow(
      'Email alerts require SMTP configuration',
    );

    expect(recorded()).toMatchObject({ status: 'skipped' });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('never records a relay password too short for the generic scrubber', async () => {
    sendMail.mockRejectedValue(
      new Error('535 authentication failed for hunter2'),
    );

    await expect(
      build({ ...CONFIGURED, SMTP_PASSWORD: 'hunter2' }).sendAccountMail(
        mail(),
      ),
    ).rejects.toThrow();
    expect(String(recorded().detail)).not.toContain('hunter2');
  });

  it('never records the relay password', async () => {
    sendMail.mockRejectedValue(
      new Error('535 authentication failed for relay-password-value'),
    );

    await expect(build().sendAccountMail(mail())).rejects.toThrow();
    expect(String(recorded().detail)).not.toContain('relay-password-value');
  });

  it('never records a token the message carried', async () => {
    const token = 'a'.repeat(48);
    sendMail.mockRejectedValue(
      new Error(`550 rejected body carrying ${token}`),
    );

    await expect(build().sendAccountMail(mail([token]))).rejects.toThrow();
    expect(String(recorded().detail)).not.toContain(token);
  });

  it('never lets a relay password too short for the generic scrubber reach the caller', async () => {
    sendMail.mockRejectedValue(
      new Error('535 authentication failed for hunter2'),
    );

    const failure = await build({ ...CONFIGURED, SMTP_PASSWORD: 'hunter2' })
      .sendAccountMail(mail())
      .catch((error: Error) => error);

    expect(failure.message).not.toContain('hunter2');
    expect(failure.message).toContain('[redacted]');
  });

  it('never lets the token the message carried reach the caller', async () => {
    const token = 'a'.repeat(48);
    sendMail.mockRejectedValue(
      new Error(`550 rejected body carrying ${token}`),
    );

    const failure = await build()
      .sendAccountMail(mail([token]))
      .catch((error: Error) => error);

    expect(failure.message).not.toContain(token);
  });

  it('still answers a relay that would not connect as unavailable', async () => {
    verify.mockRejectedValue(new Error('connect ECONNREFUSED'));

    const failure = await build()
      .sendAccountMail(mail())
      .catch((error: Error) => error);

    expect(failure).toBeInstanceOf(ServiceUnavailableException);
  });

  it('never lets a failed recording hide the delivery failure', async () => {
    sendMail.mockRejectedValue(new Error('smtp down'));
    create.mockRejectedValue(new Error('the delivery log is unavailable'));

    await expect(build().sendAccountMail(mail())).rejects.toThrow('smtp down');
  });
});

describe('MailerService with a sign up account', () => {
  const MAIN = {
    SMTP_HOST: 'main.example.com',
    SMTP_PORT: 587,
    SMTP_SECURE: false,
    SMTP_PASSWORD: 'hunter1',
    SMTP_FROM: 'asobeast <alerts@example.com>',
  };
  const SIGNUP = {
    SIGNUP_SMTP_HOST: 'signup.example.com',
    SIGNUP_SMTP_PORT: 2525,
    SIGNUP_SMTP_SECURE: false,
    SIGNUP_SMTP_USER: 'signup-user',
    SIGNUP_SMTP_PASSWORD: 'hunter2',
    SIGNUP_SMTP_FROM: 'asobeast <hello@example.com>',
  };
  const create = jest.fn<
    Promise<unknown>,
    [{ data: Record<string, unknown> }]
  >();

  const build = (values: Values): MailerService =>
    new MailerService(
      buildConfig(values),
      { alertDelivery: { create } } as unknown as PrismaService,
      {
        becauseThisWorkIsNotOwnedByOneWorkspace: (
          _justification: string,
          work: () => Promise<unknown>,
        ) => work(),
      } as unknown as CrossTenantAccess,
    );

  const mail = (signUp?: boolean) => ({
    kind: 'verification' as const,
    to: 'owner@example.com',
    subject: 's',
    text: 't',
    html: '<p>t</p>',
    signUp,
  });

  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue(undefined);
    verify.mockReset().mockResolvedValue(true);
    createTransport.mockClear();
    create.mockReset().mockResolvedValue({});
  });

  it('sends a flagged email through the sign up account', async () => {
    await build({ ...MAIN, ...SIGNUP }).sendAccountMail(mail(true));

    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'signup.example.com',
        port: 2525,
        auth: { user: 'signup-user', pass: 'hunter2' },
      }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ from: SIGNUP.SIGNUP_SMTP_FROM }),
    );
    expect(create.mock.calls[0][0].data).toMatchObject({
      event: 'verification',
      status: 'delivered',
    });
  });

  it.each([undefined, false])(
    'sends an account email flagged %s through the main account',
    async (signUp) => {
      await build({ ...MAIN, ...SIGNUP }).sendAccountMail(mail(signUp));

      expect(createTransport).toHaveBeenCalledTimes(1);
      expect(createTransport).toHaveBeenCalledWith(
        expect.objectContaining({ host: 'main.example.com' }),
      );
    },
  );

  it('sends every other email through the main account', async () => {
    await build({ ...MAIN, ...SIGNUP }).send(mail(true));

    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'main.example.com' }),
    );
  });

  it('sends the same flagged message through the main account when there is no second one', async () => {
    const mailer = build(MAIN);

    await mailer.sendAccountMail(mail());
    await mailer.sendAccountMail(mail(true));

    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[1]).toEqual(sendMail.mock.calls[0]);
  });

  it('never retries a refused sign up email on the main account', async () => {
    sendMail.mockRejectedValue(new Error('450 the allowance is spent'));

    await expect(
      build({ ...MAIN, ...SIGNUP }).sendAccountMail(mail(true)),
    ).rejects.toThrow('450 the allowance is spent');

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].data).toMatchObject({
      status: 'failed',
      detail: '450 the allowance is spent',
    });
  });

  it.each([true, false])(
    'removes both passwords from a failure (sign up %s)',
    async (signUp) => {
      sendMail.mockRejectedValue(new Error('535 refused hunter1 and hunter2'));

      const failure = await build({ ...MAIN, ...SIGNUP })
        .sendAccountMail(mail(signUp))
        .catch((error: Error) => error);

      for (const text of [
        (failure as Error).message,
        String(create.mock.calls[0][0].data.detail),
      ]) {
        expect(text).toContain('535 refused');
        expect(text).not.toMatch(/hunter[12]/);
      }
    },
  );
});

describe('MailerService verifying the transport', () => {
  const CONFIGURED = {
    SMTP_HOST: 'relay.example.com',
    SMTP_PORT: 587,
    SMTP_SECURE: false,
    SMTP_FROM: 'asobeast <alerts@x.c>',
  };

  const build = (): MailerService =>
    new MailerService(
      buildConfig(CONFIGURED),
      { alertDelivery: { create: jest.fn() } } as unknown as PrismaService,
      {
        becauseThisWorkIsNotOwnedByOneWorkspace: (
          _justification: string,
          work: () => Promise<unknown>,
        ) => work(),
      } as unknown as CrossTenantAccess,
    );

  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue(undefined);
    verify.mockReset().mockResolvedValue(true);
    createTransport.mockClear();
  });

  it('verifies the relay before the first message leaves', async () => {
    await build().send({
      to: 'to@x.c',
      subject: 's',
      text: 't',
      html: '<p>t</p>',
    });

    expect(verify).toHaveBeenCalledTimes(1);
    expect(verify.mock.invocationCallOrder[0]).toBeLessThan(
      sendMail.mock.invocationCallOrder[0],
    );
  });

  it('verifies once and reuses the answer for later messages', async () => {
    const mailer = build();

    await mailer.send({
      to: 'to@x.c',
      subject: 's',
      text: 't',
      html: '<p>t</p>',
    });
    await mailer.send({
      to: 'to2@x.c',
      subject: 's',
      text: 't',
      html: '<p>t</p>',
    });

    expect(verify).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledTimes(2);
  });

  it('refuses to send and names the relay response when verification fails', async () => {
    verify.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.1:587'));

    await expect(
      build().send({ to: 'to@x.c', subject: 's', text: 't', html: '<p>t</p>' }),
    ).rejects.toThrow(/relay\.example\.com:587.*ECONNREFUSED/s);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('verifies again after a failure, so a relay that comes back is used', async () => {
    const mailer = build();
    verify.mockRejectedValueOnce(new Error('connect ECONNREFUSED'));

    await expect(
      mailer.send({ to: 'to@x.c', subject: 's', text: 't', html: '<p>t</p>' }),
    ).rejects.toThrow();
    await mailer.send({
      to: 'to@x.c',
      subject: 's',
      text: 't',
      html: '<p>t</p>',
    });

    expect(verify).toHaveBeenCalledTimes(2);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('never opens a connection when no transport is configured', async () => {
    const mailer = new MailerService(
      buildConfig({}),
      { alertDelivery: { create: jest.fn() } } as unknown as PrismaService,
      {
        becauseThisWorkIsNotOwnedByOneWorkspace: (
          _justification: string,
          work: () => Promise<unknown>,
        ) => work(),
      } as unknown as CrossTenantAccess,
    );

    await expect(
      mailer.send({ to: 'to@x.c', subject: 's', text: 't', html: '<p>t</p>' }),
    ).rejects.toThrow('Email alerts require SMTP configuration');
    expect(createTransport).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });
});
