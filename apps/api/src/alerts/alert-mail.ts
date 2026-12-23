import { Injectable } from '@nestjs/common';
import type { AlertPayload } from '@asobeast/shared';
import type { OutgoingMail } from '../mail/outgoing-message';
import {
  EmailAlertUnsubscribe,
  oneClickHeaders,
} from './email-alert-unsubscribe.service';
import { AlertMailReader } from './alert-mail-reader';
import { formatEmail } from './email-format';
import { MailerService } from './mailer.service';
import { UTC_READER } from './report/moment-reader';

@Injectable()
export class AlertMail {
  constructor(
    private readonly mailer: MailerService,
    private readonly unsubscribes: EmailAlertUnsubscribe,
    private readonly readers: AlertMailReader,
  ) {}

  async compose(
    emailAlertId: string,
    to: string,
    payload: AlertPayload,
    options: { intro?: boolean } = {},
  ): Promise<OutgoingMail> {
    const links = this.unsubscribes.links({ alertId: emailAlertId, email: to });
    const email = await formatEmail(payload, {
      origin: this.mailer.origin,
      unsubscribe: links?.page ?? null,
      intro: options.intro === true,
      reader:
        payload.event === 'alerts.batch'
          ? UTC_READER
          : await this.readers.readerFor(to),
    });
    return { to, ...email, headers: oneClickHeaders(links) };
  }
}
