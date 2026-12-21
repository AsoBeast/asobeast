import { SETTINGS_PATH, UPGRADE_PATH } from '@asobeast/shared';
import type { DeclineReminderDay } from './dunning';
import type { TrialNoticeDay } from './trial-notices';

export interface AccountMailAction {
  label: string;
  path: string;
}

export interface AccountMail {
  subject: string;
  heading: string;
  body: string[];
  action?: AccountMailAction;
}

const PLAN_SETTINGS_PATH = `${SETTINGS_PATH}#plan`;

const UPDATE_PAYMENT_METHOD: AccountMailAction = {
  label: 'Update payment method',
  path: PLAN_SETTINGS_PATH,
};

const FINISH_PAYMENT: AccountMailAction = {
  label: 'Finish the payment',
  path: PLAN_SETTINGS_PATH,
};

const HOW_TO_FINISH_PAYMENT =
  'In the billing portal you can pay with another card or confirm the payment with your bank. The plan starts as soon as the charge goes through.';

const IMPORT_FIRST_APP: AccountMailAction = {
  label: 'Import your first app',
  path: '/',
};

const CHOOSE_A_PLAN: AccountMailAction = {
  label: 'Choose a plan',
  path: UPGRADE_PATH,
};

function timeLeftHeading(timeLeft: string): string {
  return `${timeLeft.charAt(0).toUpperCase()}${timeLeft.slice(1)} left`;
}

function legacyTrialNotice(
  day: TrialNoticeDay,
  endsOn: string,
  timeLeft: string,
): AccountMail {
  const notices: Record<TrialNoticeDay, AccountMail> = {
    0: {
      subject: 'Your asobeast trial has started',
      heading: 'Your trial has started',
      body: [
        `Your trial runs until ${endsOn}, with the full Indie limits.`,
        'The metadata audit, keyword extraction, competitor discovery and the gap finder work from the first import, so start there.',
        'First positions usually arrive within minutes, and trends become readable from day three.',
      ],
      action: IMPORT_FIRST_APP,
    },
    3: {
      subject: 'Your first asobeast rankings are in',
      heading: 'Your first rankings are in',
      body: [
        'Three days of positions are recorded, which is enough for the keyword monitor to show movement rather than a single point.',
        'Open the action center to see what changed and what to do about it.',
        `Your trial runs until ${endsOn}.`,
      ],
      action: { label: 'Open the Action Center', path: '/actions' },
    },
    5: {
      subject: `${timeLeftHeading(timeLeft)} on your asobeast trial`,
      heading: `${timeLeftHeading(timeLeft)} on your trial`,
      body: [
        `Your trial ends on ${endsOn}.`,
        'Everything collected so far stays yours, whether or not you subscribe.',
        'Choose a plan to keep the daily collection running.',
      ],
      action: CHOOSE_A_PLAN,
    },
    8: {
      subject: 'Your asobeast trial has ended',
      heading: 'Your trial has ended',
      body: [
        'Daily collection has stopped, and nothing has been deleted.',
        'You can still read and export everything AsoBeast collected during the trial.',
        'Choose a plan to start collecting again.',
      ],
      action: { label: 'Pick up where you left off', path: UPGRADE_PATH },
    },
  };
  return notices[day];
}

export interface TrialNoticeContext {
  card: boolean;
  days: number;
  plan: string;
  price: string | null;
  endsOn: string;
  timeLeft: string;
  cancelling: boolean;
  chargeFailed: boolean;
  firstAppId: string | null;
}

const BILLING_SETTINGS: AccountMailAction = {
  label: 'Open billing settings',
  path: PLAN_SETTINGS_PATH,
};

interface NextStep {
  line: string;
  action: AccountMailAction;
}

function firstStepOf(firstAppId: string | null): NextStep {
  if (firstAppId === null) {
    return {
      line: 'Paste an App Store or Google Play link to begin. First positions usually arrive within minutes.',
      action: IMPORT_FIRST_APP,
    };
  }
  return {
    line: 'Your first app is added, and its first positions usually arrive within minutes.',
    action: { label: 'See your first rankings', path: `/apps/${firstAppId}` },
  };
}

export function trialNotice(
  day: TrialNoticeDay,
  context: TrialNoticeContext,
): AccountMail {
  if (!context.card) {
    return legacyTrialNotice(day, context.endsOn, context.timeLeft);
  }
  if (day === 8) return cardTrialEnded(context.chargeFailed);
  if (context.price === null) {
    return legacyTrialNotice(day, context.endsOn, context.timeLeft);
  }
  return cardTrialNotice(day, { ...context, price: context.price });
}

type CardTrialDay = Exclude<TrialNoticeDay, 8>;

function cardTrialNotice(
  day: CardTrialDay,
  {
    days,
    plan,
    price,
    endsOn,
    timeLeft,
    cancelling,
    firstAppId,
  }: TrialNoticeContext & {
    price: string;
  },
): AccountMail {
  const firstStep = firstStepOf(firstAppId);
  const notices: Record<CardTrialDay, () => AccountMail> = {
    0: () => ({
      subject: 'Your asobeast trial has started',
      heading: 'Your trial has started',
      body: [
        `Your ${days} day trial of ${plan} runs until ${endsOn}.`,
        firstStep.line,
        `Nothing is charged until then. On ${endsOn} your card is charged ${price}. Cancel from Settings, Plan before then and nothing is charged.`,
      ],
      action: firstStep.action,
    }),
    3: () => legacyTrialNotice(3, endsOn, timeLeft),
    5: () => ({
      subject: `${timeLeftHeading(timeLeft)} on your asobeast trial`,
      heading: `${timeLeftHeading(timeLeft)} on your trial`,
      body: cancelling
        ? [
            `Your trial ends on ${endsOn}. It is cancelled, so nothing is charged.`,
            'Everything collected so far stays yours. Resume the plan from Settings, Plan to keep the daily collection running.',
          ]
        : [
            `Your ${plan} trial ends on ${endsOn}. Your card is then charged ${price}.`,
            'To stop that, cancel from Settings, Plan before then; everything collected stays yours either way.',
          ],
      action: BILLING_SETTINGS,
    }),
  };
  return notices[day]();
}

function cardTrialEnded(chargeFailed: boolean): AccountMail {
  return {
    subject: 'Your asobeast trial has ended',
    heading: 'Your trial has ended',
    body: [
      'Your trial has ended and collection has stopped. Nothing has been deleted.',
      'You can still read and export everything AsoBeast collected during the trial.',
      chargeFailed
        ? `The first charge did not go through. ${HOW_TO_FINISH_PAYMENT}`
        : 'Choose a plan to start collecting again.',
    ],
    action: chargeFailed ? FINISH_PAYMENT : CHOOSE_A_PLAN,
  };
}

export function trialRefused(): AccountMail {
  return {
    subject: 'Your asobeast free trial could not start',
    heading: 'Your free trial could not start',
    body: [
      'This card or email has already had a free trial, so this one did not start and nothing was charged.',
      'Choose a plan to start today.',
    ],
    action: CHOOSE_A_PLAN,
  };
}

export function signupReminder(days: number): AccountMail {
  return {
    subject: 'One step left to start your asobeast trial',
    heading: 'One step left to start your trial',
    body: [
      `Your account is ready. Choose a plan and add a card to start your ${days} day free trial.`,
      'Once you add an app, its first positions usually arrive within minutes, and the metadata audit and competitor discovery work from the first import.',
      'You pay $0 today, and the plan is charged when the trial ends. If you cancel from Settings, Plan before then, nothing is charged.',
      'This is the only reminder we send about it.',
    ],
    action: CHOOSE_A_PLAN,
  };
}

export function paymentFailed(): AccountMail {
  return {
    subject: 'Your asobeast payment did not go through',
    heading: 'Your payment did not go through',
    body: [
      'The last charge for your subscription was declined, which is usually an expired card.',
      'Nothing has been switched off. Stripe will retry over the next couple of weeks, and access continues while it does.',
      'Update your payment method to keep the subscription running.',
    ],
    action: UPDATE_PAYMENT_METHOD,
  };
}

export interface OwedCharge {
  plan: string;
  price: string;
}

function firstChargeLine(charge: OwedCharge | null): string {
  const owed = charge
    ? `your ${charge.plan} plan, ${charge.price},`
    : 'your plan';
  return `The first charge of ${owed} did not go through when the trial ended, so collection is paused.`;
}

export function trialChargeFailed(charge: OwedCharge | null): AccountMail {
  return {
    subject: 'Your asobeast trial ended, but the payment did not go through',
    heading: 'Your trial ended, but the payment did not go through',
    body: [
      firstChargeLine(charge),
      'The usual reasons are a low balance, an expired card, or a bank that blocks the payment or asks you to confirm it.',
      HOW_TO_FINISH_PAYMENT,
      'Nothing has been deleted. Everything collected during the trial stays readable and exportable.',
    ],
    action: FINISH_PAYMENT,
  };
}

export function declinedChargeReminder(day: DeclineReminderDay): AccountMail {
  const reminders: Record<DeclineReminderDay, AccountMail> = {
    3: {
      subject: 'Your asobeast plan is waiting for its first payment',
      heading: 'Your plan is waiting for its first payment',
      body: [
        'The first charge of your plan has not gone through yet, so collection is still paused.',
        'Your apps, keywords and history are kept, but no new positions are recorded until the plan starts.',
        HOW_TO_FINISH_PAYMENT,
      ],
      action: FINISH_PAYMENT,
    },
    7: {
      subject: 'Last reminder: your asobeast plan is still unpaid',
      heading: 'Your plan is still unpaid',
      body: [
        'The first charge of your plan has not gone through, so collection stays paused.',
        HOW_TO_FINISH_PAYMENT,
        'If you leave it, collection stays paused and no more reminders are sent.',
        'Everything collected during the trial stays readable and exportable.',
      ],
      action: FINISH_PAYMENT,
    },
  };
  return reminders[day];
}

export function downgradeWarning(
  plan: string,
  effectiveOn: string,
  over: { resource: string; used: number; limit: number }[],
): AccountMail {
  return {
    subject: `Your asobeast plan changes to ${plan} on ${effectiveOn}`,
    heading: `Your plan changes to ${plan} on ${effectiveOn}`,
    body: [
      `You are over the ${plan} limits on ${over.map((entry) => entry.resource).join(' and ')}.`,
      ...over.map(
        (entry) =>
          `${entry.resource}: ${entry.used} tracked against a limit of ${entry.limit}.`,
      ),
      'Nothing is deleted. From the effective date the daily run covers the first items in a stable order and leaves the rest untouched.',
      'Choose what to keep before then.',
    ],
    action: { label: 'Choose what to keep', path: '/' },
  };
}
