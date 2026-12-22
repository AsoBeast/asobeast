import { ServiceUnavailableException } from '@nestjs/common';
import { SmtpAccount, type SmtpAccountSettings } from './smtp-account';

const sendMail = jest.fn();
const verify = jest.fn();
const connect = jest.fn(() => ({ sendMail, verify }));

const SETTINGS: SmtpAccountSettings = {
  host: 'relay.example.com',
  port: 2525,
  secure: false,
  user: 'relay-user',
  password: 'hunter2',
  from: 'asobeast <alerts@example.com>',
};

const MAIL = { to: 'to@x.c', subject: 's', text: 't', html: '<p>t</p>' };

const build = (over: Partial<SmtpAccountSettings> = {}): SmtpAccount =>
  new SmtpAccount({ ...SETTINGS, ...over }, connect);

const failureOf = (work: Promise<unknown>): Promise<Error> =>
  work.then(
    () => new Error('it was sent'),
    (error: Error) => error,
  );

describe('SmtpAccount', () => {
  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue(undefined);
    verify.mockReset().mockResolvedValue(true);
    connect.mockClear();
  });

  it.each([
    ['host', { host: undefined }],
    ['from', { from: undefined }],
  ])('is not enabled without %s', (_name, over) => {
    expect(build(over).enabled).toBe(false);
  });

  it('is enabled with a host and a sender', () => {
    expect(build().enabled).toBe(true);
  });

  it('opens no connection before the first message', () => {
    build();

    expect(connect).not.toHaveBeenCalled();
  });

  it('sends from its own sender over one verified connection', async () => {
    const account = build();

    await account.send(MAIL);
    await account.send(MAIL);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ from: SETTINGS.from, to: MAIL.to }),
    );
  });

  it('verifies again after a failed verification', async () => {
    const account = build();
    verify.mockRejectedValueOnce(new Error('connect ECONNREFUSED'));

    await expect(account.send(MAIL)).rejects.toThrow('ECONNREFUSED');
    await account.send(MAIL);

    expect(verify).toHaveBeenCalledTimes(2);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('names its own host and port when the relay does not connect', async () => {
    verify.mockRejectedValue(new Error('connect ECONNREFUSED'));

    const failure = await failureOf(build().send(MAIL));

    expect(failure).toBeInstanceOf(ServiceUnavailableException);
    expect(failure.message).toContain('relay.example.com:2525');
  });

  it.each([
    ['the relay does not connect', verify],
    ['the relay refuses the message', sendMail],
  ])('scrubs its own password when %s', async (_case, step) => {
    step.mockRejectedValue(new Error('535 refused relay-user:hunter2'));

    const failure = await failureOf(build().send(MAIL));

    expect(failure.message).toContain('535 refused');
    expect(failure.message).not.toContain('hunter2');
  });
});
