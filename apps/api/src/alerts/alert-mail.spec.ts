import { AlertMail } from './alert-mail';
import type { AlertMailReader } from './alert-mail-reader';
import type { EmailAlertUnsubscribe } from './email-alert-unsubscribe.service';
import { batch, dropped } from './email-fixtures.fixture';
import type { MailerService } from './mailer.service';

describe('AlertMail', () => {
  const readerFor = jest.fn();
  const mail = new AlertMail(
    { origin: null } as MailerService,
    { links: () => null } as unknown as EmailAlertUnsubscribe,
    { readerFor } as unknown as AlertMailReader,
  );

  beforeEach(() =>
    readerFor
      .mockReset()
      .mockResolvedValue({ timeZone: 'Asia/Kathmandu', clock: '12h' }),
  );

  it('words an instant alert for the person it goes to', async () => {
    const { to, text } = await mail.compose('ea_1', 'ops@example.com', dropped);

    expect(readerFor).toHaveBeenCalledTimes(1);
    expect(readerFor).toHaveBeenCalledWith('ops@example.com');
    expect(to).toBe('ops@example.com');
    expect(text).toContain('11 Jul 2026, 5:45 AM UTC+5:45');
  });

  it('looks nobody up for a report, which words no clock time', async () => {
    const { text } = await mail.compose('ea_1', 'ops@example.com', batch);

    expect(readerFor).not.toHaveBeenCalled();
    expect(text).toContain('Days in UTC');
  });
});
