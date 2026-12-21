import { signupReminder } from '../../billing/account-mail';
import { BillingNoticeEmail } from '../../billing/billing-notice-email';
import { PREVIEW_ORIGIN } from './preview-origin';

export default function SignupReminderPreview() {
  return (
    <BillingNoticeEmail mail={signupReminder(7)} origin={PREVIEW_ORIGIN} />
  );
}
