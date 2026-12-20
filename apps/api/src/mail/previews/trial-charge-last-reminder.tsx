import { declinedChargeReminder } from '../../billing/account-mail';
import { BillingNoticeEmail } from '../../billing/billing-notice-email';
import { PREVIEW_ORIGIN } from './preview-origin';

export default function TrialChargeLastReminderPreview() {
  return (
    <BillingNoticeEmail
      mail={declinedChargeReminder(7)}
      origin={PREVIEW_ORIGIN}
    />
  );
}
