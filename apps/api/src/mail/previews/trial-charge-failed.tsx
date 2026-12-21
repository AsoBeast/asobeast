import { trialChargeFailed } from '../../billing/account-mail';
import { BillingNoticeEmail } from '../../billing/billing-notice-email';
import { PREVIEW_ORIGIN } from './preview-origin';

export default function TrialChargeFailedPreview() {
  return (
    <BillingNoticeEmail
      mail={trialChargeFailed({ plan: 'Indie', price: '$10 per month' })}
      origin={PREVIEW_ORIGIN}
    />
  );
}
