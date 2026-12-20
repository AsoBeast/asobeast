import { trialNotice } from '../../billing/account-mail';
import { BillingNoticeEmail } from '../../billing/billing-notice-email';
import { PREVIEW_ORIGIN } from './preview-origin';
import { PREVIEW_TRIAL } from './preview-trial';

export default function TrialDay0WithAppPreview() {
  return (
    <BillingNoticeEmail
      mail={trialNotice(0, { ...PREVIEW_TRIAL, firstAppId: 'app_1' })}
      origin={PREVIEW_ORIGIN}
    />
  );
}
