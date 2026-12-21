import { declinedChargeReminder } from '../../billing/account-mail';
import { BillingNoticeEmail } from '../../billing/billing-notice-email';
import { PREVIEW_ORIGIN } from './preview-origin';

export default function TrialChargeReminderPreview() {
  return (
    <BillingNoticeEmail
      mail={declinedChargeReminder(3)}
      origin={PREVIEW_ORIGIN}
    />
  );
}
