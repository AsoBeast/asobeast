import {
  PLANS,
  paidPlanOf,
  planPriceLabel,
  type AccountPlan,
  type BillingCatalog,
  type BillingInterval,
  type PaidPlanName,
  type PlanLimit,
  type PlanLimits,
  type TrialOffer,
} from "@asobeast/shared";
import { formatMomentDate, pluralize } from "@/lib/format";

export type PlanAction =
  "current" | "checkout" | "trial" | "change" | "resume" | "pending";

export const PAYMENT_CONFIRMING =
  "Your payment is being confirmed. This usually takes a minute; if it has not completed within a day the attempt expires and you can choose a plan again.";

export const HANDLED_BY_LINK =
  "Payments are handled by Link, a Stripe affiliate and the merchant of record. Prices are in US dollars; checkout adds sales tax or VAT where it applies and can charge in your local currency. Cancel any time from settings.";

export const HANDLED_BY_STRIPE =
  "Payments are handled by Stripe. Cancel any time from settings.";

export const CHECKOUT_UNCONFIGURED =
  "Checkout is not configured on this instance.";

export const TRIAL_REFUSED =
  "This card or email has already had a free trial. Choose a plan to start today.";

export const COLLECTION_PAUSED =
  "Collection is paused. Everything AsoBeast has already gathered stays readable and exportable.";

const SUSPENDED_SCOPE =
  "Your data stays readable and exportable and billing stays open, but changes and the daily run are paused. Contact the operator of this instance to lift it.";

export function suspensionNotice(reason: string | null | undefined): string {
  const cause = reason?.trim().replace(/[.!?]+$/, "");
  const subject = cause
    ? `This workspace is suspended: ${cause}.`
    : "This workspace is suspended.";
  return `${subject} ${SUSPENDED_SCOPE}`;
}

export const MEMBER_BILLING_TITLE = "Your workspace owner manages billing";

export const MEMBER_BILLING_NOTE = `${MEMBER_BILLING_TITLE}.`;

export const ASK_THE_OWNER = "Ask your workspace owner to choose a plan.";

const CHOOSE_A_PLAN = "Choose a plan to unlock AsoBeast.";

const PLAN_ENDED = "Your plan has ended. Your data is still here.";

const START_ON_THE_PLAN_PAGE = "Start your free trial from the plan page.";

const DAY_MS = 24 * 60 * 60 * 1000;

const STALLED_ON_THE_PAYWALL =
  "Your subscription stopped collecting. Pay the open invoice in the billing portal, or add a payment method if none is open, and it picks up where it left off.";

const TRIAL_CHARGE_DECLINED =
  "Your trial ended, but the payment did not go through. Pay with another card or confirm it with your bank in the billing portal to start your plan.";

const STALLED_IN_SETTINGS =
  "Your subscription stopped collecting. Pay the open invoice in the billing portal, or add a payment method if none is open, and tracking resumes.";

const ACTION_LABEL: Record<Exclude<PlanAction, "checkout">, string> = {
  current: "Current plan",
  trial: "Pay $0 today and start your free trial",
  change: "Change in the billing portal",
  resume: "Resume in the billing portal",
  pending: "Confirming your payment",
};

function stalled(plan: AccountPlan): boolean {
  return plan.subscriptionStalled === true;
}

function pending(plan: AccountPlan): boolean {
  return plan.subscriptionPending === true;
}

function cardTrialEnd(plan: AccountPlan): string | null {
  return plan.trialing === true ? plan.trialEndsAt : null;
}

export function trialChargeDeclined(plan: AccountPlan | undefined): boolean {
  return plan?.trialChargeFailed === true;
}

export function pausedPlanOf(
  plan: AccountPlan | undefined,
): AccountPlan | undefined {
  return plan?.entitled === false ? plan : undefined;
}

export function pausedNotice(
  plan: AccountPlan | undefined,
  isMember: boolean,
): string {
  if (isMember) return `${COLLECTION_PAUSED} ${ASK_THE_OWNER}`;
  return trialChargeDeclined(plan) ? TRIAL_CHARGE_DECLINED : COLLECTION_PAUSED;
}

function scheduledSwitch(plan: AccountPlan, zone: string): string | null {
  if (!plan.scheduledPlan || !plan.renewsAt) return null;
  return `${PLANS[plan.scheduledPlan].displayName} on ${formatMomentDate(plan.renewsAt, zone)}`;
}

export function trialPriceLabel(plan: AccountPlan): string | null {
  const paid = paidPlanOf(plan.plan);
  return paid && plan.billingInterval
    ? planPriceLabel(paid, plan.billingInterval)
    : null;
}

function accessContinues(endsAt: string, zone: string): string {
  return `Access continues until ${formatMomentDate(endsAt, zone)}.`;
}

function nothingCharged(endsAt: string, zone: string): string {
  return `Cancelled. Your trial ends on ${formatMomentDate(endsAt, zone)} and nothing is charged.`;
}

function thenCharged(plan: AccountPlan): string {
  const price = trialPriceLabel(plan);
  return price ? `, then ${price}` : "";
}

export function trialBannerLine(
  daysLeft: number,
  plan: AccountPlan | undefined,
  zone: string,
): string {
  if (plan?.cancelAtPeriodEnd && plan.trialEndsAt) {
    return `Trial ends on ${formatMomentDate(plan.trialEndsAt, zone)}. Nothing will be charged.`;
  }
  const remaining = `Trial ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`;
  const price = plan ? trialPriceLabel(plan) : null;
  return price
    ? `${remaining}, then ${PLANS[plan?.plan ?? "free"].displayName} at ${price}.`
    : `${remaining}.`;
}

export function sellingTrial(catalog: BillingCatalog | undefined): boolean {
  return catalog?.enabled !== false;
}

export function planOnSale(
  plan: AccountPlan | undefined,
  catalog: BillingCatalog | undefined,
): AccountPlan | undefined {
  if (!plan?.trialOffer || sellingTrial(catalog)) return plan;
  return { ...plan, trialOffer: null };
}

export function planAction(
  plan: AccountPlan | undefined,
  name: PaidPlanName,
): PlanAction {
  if (plan?.plan === name) return "current";
  if (plan && pending(plan)) return "pending";
  if (!plan?.subscribed) return plan?.trialOffer ? "trial" : "checkout";
  return stalled(plan) ? "resume" : "change";
}

export function paywallHeading(plan: AccountPlan | undefined): string {
  return plan?.trialOffer
    ? `Start your ${plan.trialOffer.days} day free trial`
    : "Keep optimizing without limits";
}

export interface ViewerClock {
  now: Date;
  timeZone: string;
}

export function trialEndsOn(offer: TrialOffer, now: Date): Date {
  return new Date(now.getTime() + offer.days * DAY_MS);
}

export function trialEndLabel(
  offer: TrialOffer,
  { now, timeZone }: ViewerClock,
): string {
  return formatMomentDate(trialEndsOn(offer, now), timeZone);
}

function trialLine(offer: TrialOffer, clock: ViewerClock): string {
  return `Pay $0 today. Your trial ends on ${trialEndLabel(offer, clock)}, then the plan you choose is charged, plus any VAT or sales tax, and renews until you cancel. Cancel any time from settings.`;
}

export const CONFIRM_EMAIL_TITLE = "Confirm your email";

export const EMAIL_CONFIRMED_TITLE = "Your email is confirmed";

export const PAYMENT_OPEN_ELSEWHERE =
  "The payment form is open in another tab or window. Finish there, or continue here instead.";

export const CONTINUE_HERE = "Continue here";

export const CONFIRM_EMAIL_CAPTION =
  "Check your spam folder if it has not arrived. The link works for a day.";

export const WRONG_ADDRESS = "Wrong address?";

export const REGISTER_AGAIN = "and register again.";

export interface ConfirmEmailParts {
  before: string;
  address: string;
  after: string;
}

export function confirmEmailParts(
  email: string,
  offered: boolean,
): ConfirmEmailParts {
  return {
    before: "Thank you for registering. We sent a link to ",
    address: email,
    after: `. Open it to continue${offered ? " to your free trial" : ""}.`,
  };
}

export const PAYMENT_TITLE = "Payment";

export const CHOOSE_A_PLAN_TITLE = "Choose a plan";

export function featuresTitle(name: PaidPlanName): string {
  return `What ${PLANS[name].displayName} includes`;
}

function limitLine(limit: PlanLimit, singular: string): string {
  return limit === null ? `Unlimited ${singular}s` : pluralize(limit, singular);
}

export function limitHighlights({
  apps,
  keywordMarkets,
}: Pick<PlanLimits, "apps" | "keywordMarkets">): readonly string[] {
  return [limitLine(apps, "app"), limitLine(keywordMarkets, "keyword market")];
}

export function planHighlights(name: PaidPlanName): readonly string[] {
  return limitHighlights(PLANS[name].limits);
}

export const FAQ_TITLE = "Questions";

export const EVERY_PLAN_INCLUDES = "Every plan includes";

export const SECURE_BY_STRIPE = "Secure payments processed by Stripe.";

export const NEED_HELP = "Need help?";

export const CONTACT_SUPPORT = "Contact support";

export const CHECKOUT_UNREACHABLE = "Checkout could not be opened. Try again.";

export const PLAN_UNREACHABLE =
  "Your plan could not be loaded. Check your connection, then try again.";

export const PRICES_UNREACHABLE =
  "The prices could not be loaded. Check your connection, then try again.";

export const CHECKOUT_OPENED_ELSEWHERE =
  "This form was closed because the payment form was opened again in another tab or window. To pay here, try again.";

export const CHECKOUT_REOPENING = "Opening checkout…";

export const CHECKOUT_PRICE_MISSING = "Checkout is not configured yet";

export const CHECKOUT_START_FAILED = "Could not start checkout. Try again.";

export const PORTAL_OPEN_FAILED =
  "Could not open the billing portal. Try again.";

export const PLAN_NOT_CHECKED = "Your plan could not be checked yet";

export const PLAN_FOLLOWS =
  "Anything you paid or changed at Stripe is safe and your plan will follow. Reload the page in a few minutes to see it.";

export const EVERY_PLAN_FEATURES: readonly string[] = [
  "Daily keyword rank tracking across every storefront",
  "Popularity, difficulty and opportunity scoring",
  "Competitor discovery and metadata audits",
  "AI audit and metadata drafts",
  "Alerts by email and webhook",
  "Personal API tokens and the MCP server",
];

const BUYS: readonly PlanAction[] = ["checkout", "trial"];

export function buysPlan(action: PlanAction): boolean {
  return BUYS.includes(action);
}

export function planCardLabel(
  name: PaidPlanName,
  interval: BillingInterval,
  action: PlanAction,
): string {
  const label = `${PLANS[name].displayName}, ${planPriceLabel(name, interval)}`;
  return action === "current" ? `${label}, current plan` : label;
}

export function savingPercent(name: PaidPlanName): number {
  const { monthlyUsd, annualUsd } = PLANS[name].prices;
  if (!monthlyUsd || !annualUsd) return 0;
  return Math.round(((12 * monthlyUsd - annualUsd) / (12 * monthlyUsd)) * 100);
}

export function trustLines(
  offer: TrialOffer,
  clock: ViewerClock,
): readonly string[] {
  const endsOn = trialEndLabel(offer, clock);
  return [
    `No risk: cancel before ${endsOn} and nothing is charged`,
    `Pay nothing for the first ${offer.days} days`,
    "Cancel any time from settings",
  ];
}

export interface TrialBarParts {
  before: string;
  free: string;
  middle: string;
  endsOn: string;
  after: string;
}

export function trialBarParts(
  offer: TrialOffer,
  clock: ViewerClock,
): TrialBarParts {
  return {
    before: `Your ${offer.days} day trial is `,
    free: "100% free",
    middle: ", ending ",
    endsOn: trialEndLabel(offer, clock),
    after: ". Cancel any time from settings.",
  };
}

export function planActionLabel(
  action: PlanAction,
  displayName: string,
): string {
  return action === "checkout" ? `Choose ${displayName}` : ACTION_LABEL[action];
}

function paywallTrialLine(plan: AccountPlan, zone: string): string | null {
  const trialEnd = cardTrialEnd(plan);
  if (trialEnd) {
    return plan.cancelAtPeriodEnd
      ? nothingCharged(trialEnd, zone)
      : `Your trial runs until ${formatMomentDate(trialEnd, zone)}${thenCharged(plan)}. Change or cancel it in the billing portal.`;
  }
  if (trialChargeDeclined(plan)) return TRIAL_CHARGE_DECLINED;
  if (plan.plan === "trial" && plan.trialEndsAt) {
    return `Your trial is active until ${formatMomentDate(plan.trialEndsAt, zone)}.`;
  }
  return null;
}

function settingsTrialLine(plan: AccountPlan, zone: string): string | null {
  if (plan.plan === "trial" && plan.trialEndsAt) {
    return `Trial active until ${formatMomentDate(plan.trialEndsAt, zone)}.`;
  }
  const trialEnd = cardTrialEnd(plan);
  if (!trialEnd) return null;
  return plan.cancelAtPeriodEnd
    ? nothingCharged(trialEnd, zone)
    : `Trial until ${formatMomentDate(trialEnd, zone)}${thenCharged(plan)}.`;
}

function lapsedLine(plan: AccountPlan, zone: string): string | null {
  if (plan.entitled) return null;
  if (plan.trialEndsAt && !plan.everPaid) {
    return `Your trial ended on ${formatMomentDate(plan.trialEndsAt, zone)}. Your data is still here.`;
  }
  if (!plan.renewsAt && !plan.everPaid) return null;
  return plan.subscribed && !plan.cancelAtPeriodEnd
    ? CHOOSE_A_PLAN
    : PLAN_ENDED;
}

export function paywallStatusLine(
  plan: AccountPlan | undefined,
  clock: ViewerClock,
): string {
  if (!plan) return CHOOSE_A_PLAN;
  if (pending(plan)) return PAYMENT_CONFIRMING;
  if (plan.trialRefused) return TRIAL_REFUSED;
  if (plan.trialOffer && !plan.subscribed) {
    return trialLine(plan.trialOffer, clock);
  }
  const trial = paywallTrialLine(plan, clock.timeZone);
  if (trial) return trial;
  if (stalled(plan)) return STALLED_ON_THE_PAYWALL;
  const lapsed = lapsedLine(plan, clock.timeZone);
  if (lapsed) return lapsed;
  if (plan.cancelAtPeriodEnd && plan.renewsAt) {
    return `Your ${PLANS[plan.plan].displayName} plan is cancelled. ${accessContinues(plan.renewsAt, clock.timeZone)}`;
  }
  const switchTo = scheduledSwitch(plan, clock.timeZone);
  if (switchTo) {
    return `Your ${PLANS[plan.plan].displayName} plan switches to ${switchTo}.`;
  }
  if (plan.renewsAt) {
    return `Your ${PLANS[plan.plan].displayName} plan renews on ${formatMomentDate(plan.renewsAt, clock.timeZone)}.`;
  }
  return CHOOSE_A_PLAN;
}

export function planStatusLine(plan: AccountPlan, zone: string): string {
  if (pending(plan)) return PAYMENT_CONFIRMING;
  if (trialChargeDeclined(plan)) return TRIAL_CHARGE_DECLINED;
  if (stalled(plan)) return STALLED_IN_SETTINGS;
  if (plan.trialOffer && !plan.subscribed) return START_ON_THE_PLAN_PAGE;
  if (!plan.entitled) {
    return "Your data stays readable and exportable; tracking resumes when you choose a plan.";
  }
  const trial = settingsTrialLine(plan, zone);
  if (trial) return trial;
  if (plan.cancelAtPeriodEnd && plan.renewsAt) {
    return `Cancelled. ${accessContinues(plan.renewsAt, zone)}`;
  }
  const switchTo = scheduledSwitch(plan, zone);
  if (switchTo) return `Switches to ${switchTo}.`;
  if (plan.renewsAt)
    return `Renews on ${formatMomentDate(plan.renewsAt, zone)}.`;
  return "Billed monthly until you cancel.";
}

export function planCallToAction(plan: AccountPlan): string {
  if (plan.entitled) return "Upgrade plan";
  return stalled(plan) ? "Resume plan" : "Choose a plan";
}

export function paymentNote(catalog: BillingCatalog | undefined): string {
  if (!catalog?.enabled) return CHECKOUT_UNCONFIGURED;
  return catalog.managedPayments ? HANDLED_BY_LINK : HANDLED_BY_STRIPE;
}

export function trialPaymentNote(
  catalog: BillingCatalog | undefined,
  offer: TrialOffer | null | undefined,
  clock: ViewerClock,
): string {
  const note = paymentNote(catalog);
  if (!offer || !catalog?.enabled) return note;
  return `${note} Your card is verified now and charged on ${trialEndLabel(offer, clock)}.`;
}

export function memberPlanLine(plan: AccountPlan | undefined): string {
  if (plan && !plan.entitled) return `${COLLECTION_PAUSED} ${ASK_THE_OWNER}`;
  return "Only the workspace owner can change the plan or the payment method.";
}
