import { planRenewalTerms } from '@asobeast/shared';
import type { TrialNoticeContext } from '../../billing/account-mail';

export const PREVIEW_TRIAL: TrialNoticeContext = {
  card: true,
  days: 7,
  plan: 'Indie',
  price: planRenewalTerms('indie', 'month'),
  endsOn: '17 Oct 2026',
  timeLeft: '3 days',
  cancelling: false,
  chargeFailed: false,
  firstAppId: null,
};
