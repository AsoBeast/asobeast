import { describe, expect, it } from "vitest";
import type { AccountPlan, BillingCatalog } from "@asobeast/shared";
import {
  CHECKOUT_UNCONFIGURED,
  HANDLED_BY_STRIPE,
  PAYMENT_CONFIRMING,
  HANDLED_BY_LINK,
  confirmEmailParts,
  featuresTitle,
  memberPlanLine,
  paymentNote,
  planAction,
  planActionLabel,
  planCallToAction,
  planCardLabel,
  planHighlights,
  planOnSale,
  limitHighlights,
  planStatusLine,
  savingPercent,
  sellingTrial,
  trialBarParts,
  trialEndLabel,
  trustLines,
  paywallHeading,
  paywallStatusLine,
  pausedNotice,
  pausedPlanOf,
  TRIAL_REFUSED,
  suspensionNotice,
  trialBannerLine,
  trialEndsOn,
  trialPaymentNote,
  trialPriceLabel,
  COLLECTION_PAUSED,
  ASK_THE_OWNER,
} from "./plan-choice";
import { trialStartedToast } from "./checkout-return";
import { formatMomentDate } from "./format";

const NOW = new Date("2026-10-22T12:00:00.000Z");
const CLOCK = { now: NOW, timeZone: "UTC" };

const planOf = (over: Partial<AccountPlan> = {}): AccountPlan =>
  ({
    plan: "indie",
    displayName: "Indie",
    billing: true,
    entitled: true,
    hasBillingAccount: true,
    subscribed: true,
    subscriptionStalled: false,
    cancelAtPeriodEnd: false,
    trialEndsAt: null,
    renewsAt: null,
    ...over,
  }) as AccountPlan;

const stalled = planOf({
  plan: "free",
  entitled: false,
  subscribed: true,
  subscriptionStalled: true,
  trialEndsAt: "2026-09-01T00:00:00.000Z",
});

const drifted = planOf({
  plan: "free",
  entitled: false,
  subscribed: true,
  subscriptionStalled: false,
  trialEndsAt: null,
});

const pending = planOf({
  plan: "free",
  entitled: false,
  subscribed: true,
  subscriptionPending: true,
  trialEndsAt: "2026-09-01T00:00:00.000Z",
});

const lapsedTrial = planOf({
  plan: "free",
  entitled: false,
  subscribed: false,
  trialEndsAt: "2026-09-01T00:00:00.000Z",
});

describe("planAction", () => {
  it("marks the plan the workspace is already on", () => {
    expect(planAction(planOf(), "indie")).toBe("current");
  });

  it("sells to a workspace that holds no subscription", () => {
    expect(planAction(lapsedTrial, "indie")).toBe("checkout");
  });

  it("sells to a workspace whose plan is not loaded yet", () => {
    expect(planAction(undefined, "indie")).toBe("checkout");
  });

  it("sends a paying workspace to the portal to change plan", () => {
    expect(planAction(planOf(), "ultimate")).toBe("change");
  });

  it("never offers a checkout a held subscription would refuse", () => {
    expect(planAction(stalled, "indie")).toBe("resume");
    expect(planAction(stalled, "ultimate")).toBe("resume");
  });

  it("does not offer a resume for a live subscription local state lags behind", () => {
    expect(planAction(drifted, "indie")).toBe("change");
  });
});

describe("planActionLabel", () => {
  it("names the plan it is selling", () => {
    expect(planActionLabel("checkout", "Indie")).toBe("Choose Indie");
  });

  it("tells a stalled subscription it is resuming, not buying", () => {
    expect(planActionLabel("resume", "Indie")).toBe(
      "Resume in the billing portal",
    );
  });

  it("keeps the plan change wording for a paying workspace", () => {
    expect(planActionLabel("change", "Ultimate")).toBe(
      "Change in the billing portal",
    );
  });
});

describe("paywallStatusLine", () => {
  it("tells a refused trial why it did not start, ahead of everything else", () => {
    const refused = planOf({ trialOffer: null, trialRefused: true });

    expect(paywallStatusLine(refused, CLOCK)).toBe(TRIAL_REFUSED);
  });

  it("asks a fresh workspace to choose", () => {
    expect(paywallStatusLine(undefined, CLOCK)).toContain("Choose a plan");
  });

  it("counts down an active trial", () => {
    const line = paywallStatusLine(
      planOf({ plan: "trial", trialEndsAt: "2026-09-30T00:00:00.000Z" }),
      CLOCK,
    );

    expect(line).toContain("trial is active");
  });

  it("blames the payment method rather than the trial when a subscription stalled", () => {
    const line = paywallStatusLine(stalled, CLOCK);

    expect(line).toContain("stopped collecting");
    expect(line).not.toContain("trial ended");
  });

  it("still explains a trial that simply ran out", () => {
    expect(paywallStatusLine(lapsedTrial, CLOCK)).toContain("trial ended");
  });

  it("does not blame the payment method of a subscription that is collecting", () => {
    expect(paywallStatusLine(drifted, CLOCK)).not.toContain(
      "stopped collecting",
    );
  });

  it("names the renewal date of a paid plan", () => {
    const line = paywallStatusLine(
      planOf({ renewsAt: "2026-10-01T00:00:00.000Z" }),
      CLOCK,
    );

    expect(line).toContain("Indie");
    expect(line).toContain("renews");
  });
});

describe("planStatusLine", () => {
  it("tells a stalled subscription what restarts tracking", () => {
    expect(planStatusLine(stalled, "UTC")).toContain("payment method");
  });

  it("keeps the data reassurance for a workspace with no subscription", () => {
    expect(planStatusLine(lapsedTrial, "UTC")).toContain(
      "readable and exportable",
    );
  });

  it("reports a cancellation that has not taken effect yet", () => {
    const line = planStatusLine(
      planOf({ cancelAtPeriodEnd: true, renewsAt: "2026-10-01T00:00:00.000Z" }),
      "UTC",
    );

    expect(line).toContain("Cancelled");
  });
});

describe("paywallStatusLine for a cancelled paid plan", () => {
  const ENDS = "2026-10-01T00:00:00.000Z";
  const cancelled = planOf({
    plan: "indie",
    displayName: "Indie",
    cancelAtPeriodEnd: true,
    renewsAt: ENDS,
  });

  it("says the plan is cancelled and when access ends, never that it renews", () => {
    expect(paywallStatusLine(cancelled, CLOCK)).toBe(
      `Your Indie plan is cancelled. Access continues until ${formatMomentDate(ENDS, "UTC")}.`,
    );
  });

  it("names the day access ends in the viewer's own zone", () => {
    const zone = "America/Los_Angeles";
    expect(paywallStatusLine(cancelled, { now: NOW, timeZone: zone })).toBe(
      `Your Indie plan is cancelled. Access continues until ${formatMomentDate(ENDS, zone)}.`,
    );
    expect(formatMomentDate(ENDS, zone)).not.toBe(
      formatMomentDate(ENDS, "UTC"),
    );
  });

  it("never says access continues once the plan stopped entitling", () => {
    expect(
      paywallStatusLine({ ...cancelled, entitled: false }, CLOCK),
    ).not.toContain("Access continues");
  });

  it("keeps the renewal for a plan that was not cancelled", () => {
    expect(
      paywallStatusLine({ ...cancelled, cancelAtPeriodEnd: false }, CLOCK),
    ).toBe(`Your Indie plan renews on ${formatMomentDate(ENDS, "UTC")}.`);
  });
});

describe("paywallStatusLine for a paid plan that lapsed", () => {
  const lapsed = planOf({
    plan: "free",
    displayName: "Free",
    entitled: false,
    subscribed: false,
    cancelAtPeriodEnd: true,
    renewsAt: "2026-12-01T00:00:00.000Z",
  });
  const ENDED = "Your plan has ended. Your data is still here.";

  it("says the cancelled plan ended, never that it renews", () => {
    expect(paywallStatusLine(lapsed, CLOCK)).toBe(ENDED);
  });

  it("says the same for a plan that ended without a cancellation", () => {
    expect(
      paywallStatusLine({ ...lapsed, cancelAtPeriodEnd: false }, CLOCK),
    ).toBe(ENDED);
  });

  it("never says a live subscription ended while its renewal is not recorded yet", () => {
    expect(
      paywallStatusLine(
        { ...lapsed, subscribed: true, cancelAtPeriodEnd: false },
        CLOCK,
      ),
    ).toBe("Choose a plan to unlock AsoBeast.");
  });

  it("says a cancelled subscription ended before its deletion is recorded", () => {
    expect(paywallStatusLine({ ...lapsed, subscribed: true }, CLOCK)).toBe(
      ENDED,
    );
  });

  it("asks for a plan when nothing was ever paid for", () => {
    expect(paywallStatusLine({ ...lapsed, renewsAt: null }, CLOCK)).toBe(
      "Choose a plan to unlock AsoBeast.",
    );
  });
});

describe("paywallStatusLine for a customer who paid after the trial", () => {
  const churned = planOf({
    plan: "free",
    displayName: "Free",
    entitled: false,
    subscribed: false,
    cancelAtPeriodEnd: true,
    everPaid: true,
    trialEndsAt: "2026-03-15T00:00:00.000Z",
    renewsAt: "2026-10-01T00:00:00.000Z",
  });
  const ENDED = "Your plan has ended. Your data is still here.";

  it("says the plan ended, never that the old trial ended", () => {
    expect(paywallStatusLine(churned, CLOCK)).toBe(ENDED);
  });

  it("says the plan ended when a renewed checkout left no period end", () => {
    expect(paywallStatusLine({ ...churned, renewsAt: null }, CLOCK)).toBe(
      ENDED,
    );
  });

  it("never says a live subscription ended while its renewal is not recorded yet", () => {
    expect(
      paywallStatusLine(
        { ...churned, subscribed: true, cancelAtPeriodEnd: false },
        CLOCK,
      ),
    ).toBe("Choose a plan to unlock AsoBeast.");
  });

  it("still says the trial ended for a customer who never paid", () => {
    expect(paywallStatusLine({ ...churned, everPaid: false }, CLOCK)).toBe(
      "Your trial ended on Mar 15, 2026. Your data is still here.",
    );
  });

  it("asks for a plan after a first payment that never went through", () => {
    expect(
      paywallStatusLine(
        { ...churned, everPaid: false, trialEndsAt: null, renewsAt: null },
        CLOCK,
      ),
    ).toBe("Choose a plan to unlock AsoBeast.");
  });
});

describe("a plan switch scheduled for the end of the period", () => {
  const RENEWS = "2026-12-01T00:00:00.000Z";
  const scheduled = planOf({
    plan: "ultimate",
    displayName: "Ultimate",
    renewsAt: RENEWS,
    scheduledPlan: "indie",
  });

  it("names the next plan and the day it starts in settings", () => {
    expect(planStatusLine(scheduled, "UTC")).toBe(
      `Switches to Indie on ${formatMomentDate(RENEWS, "UTC")}.`,
    );
  });

  it("names the switch on the paywall instead of a renewal", () => {
    expect(paywallStatusLine(scheduled, CLOCK)).toBe(
      `Your Ultimate plan switches to Indie on ${formatMomentDate(RENEWS, "UTC")}.`,
    );
  });

  it("keeps the renewal line when nothing is scheduled", () => {
    expect(planStatusLine({ ...scheduled, scheduledPlan: null }, "UTC")).toBe(
      `Renews on ${formatMomentDate(RENEWS, "UTC")}.`,
    );
    expect(
      planStatusLine({ ...scheduled, scheduledPlan: undefined }, "UTC"),
    ).toBe(`Renews on ${formatMomentDate(RENEWS, "UTC")}.`);
  });

  it("names no day it does not know", () => {
    expect(planStatusLine({ ...scheduled, renewsAt: null }, "UTC")).toBe(
      "Billed monthly until you cancel.",
    );
  });

  it("lets a cancellation outrank the switch", () => {
    expect(
      planStatusLine({ ...scheduled, cancelAtPeriodEnd: true }, "UTC"),
    ).toBe(
      `Cancelled. Access continues until ${formatMomentDate(RENEWS, "UTC")}.`,
    );
  });

  it("lets a cancellation outrank the switch on the paywall", () => {
    expect(
      paywallStatusLine({ ...scheduled, cancelAtPeriodEnd: true }, CLOCK),
    ).toBe(
      `Your Ultimate plan is cancelled. Access continues until ${formatMomentDate(RENEWS, "UTC")}.`,
    );
  });

  it("lets a stalled subscription outrank the switch", () => {
    expect(planStatusLine({ ...stalled, scheduledPlan: "indie" }, "UTC")).toBe(
      planStatusLine(stalled, "UTC"),
    );
  });
});

describe("planCallToAction", () => {
  it("offers the upgrade an entitled workspace can take", () => {
    expect(planCallToAction(planOf())).toBe("Upgrade plan");
  });

  it("offers to resume rather than to choose again", () => {
    expect(planCallToAction(stalled)).toBe("Resume plan");
  });

  it("offers a plan to a workspace that holds none", () => {
    expect(planCallToAction(lapsedTrial)).toBe("Choose a plan");
  });

  it("does not offer a resume for a subscription that never stalled", () => {
    expect(planCallToAction(drifted)).toBe("Choose a plan");
  });
});

describe("a first payment still being confirmed", () => {
  it("waits on every paid plan instead of selling or sending to the portal", () => {
    expect(planAction(pending, "indie")).toBe("pending");
    expect(planAction(pending, "ultimate")).toBe("pending");
    expect(planActionLabel("pending", "Indie")).toBe("Confirming your payment");
  });

  it("says the payment is confirming on the paywall and in settings", () => {
    expect(paywallStatusLine(pending, CLOCK)).toBe(PAYMENT_CONFIRMING);
    expect(planStatusLine(pending, "UTC")).toBe(PAYMENT_CONFIRMING);
  });

  it("says the payment is confirming ahead of a trial that is still running", () => {
    const trialing = { ...pending, plan: "trial" as const };

    expect(paywallStatusLine(trialing, CLOCK)).toBe(PAYMENT_CONFIRMING);
    expect(planAction(trialing, "indie")).toBe("pending");
  });

  it("still marks the plan a pending workspace is already on", () => {
    expect(planAction({ ...pending, plan: "indie" }, "indie")).toBe("current");
  });
});

describe("a trial offered on the wall", () => {
  const offered = planOf({
    plan: "free",
    entitled: false,
    subscribed: false,
    hasBillingAccount: false,
    trialOffer: { days: 7 },
  });
  const ENDS_ON = formatMomentDate("2026-10-29T12:00:00.000Z", "UTC");

  it("starts a free trial instead of a checkout", () => {
    expect(planAction(offered, "indie")).toBe("trial");
    expect(planAction(offered, "ultimate")).toBe("trial");
    expect(planActionLabel("trial", "Indie")).toBe(
      "Pay $0 today and start your free trial",
    );
    expect(planActionLabel("checkout", "Indie")).toBe("Choose Indie");
  });

  it("never offers the trial over a held or pending subscription", () => {
    expect(planAction({ ...offered, subscribed: true }, "indie")).toBe(
      "change",
    );
    expect(
      planAction(
        { ...offered, subscribed: true, subscriptionPending: true },
        "indie",
      ),
    ).toBe("pending");
  });

  it("heads the wall with the trial length", () => {
    expect(paywallHeading(offered)).toBe("Start your 7 day free trial");
    expect(paywallHeading(planOf({ trialOffer: null }))).toBe(
      "Keep optimizing without limits",
    );
    expect(paywallHeading(undefined)).toBe("Keep optimizing without limits");
  });

  it("ends the trial the offered number of days from now", () => {
    expect(trialEndsOn({ days: 7 }, NOW).toISOString()).toBe(
      "2026-10-29T12:00:00.000Z",
    );
  });

  it("names the zero charge, the end date and how to cancel", () => {
    const line = `Pay $0 today. Your trial ends on ${ENDS_ON}, then the plan you choose is charged, plus any VAT or sales tax, and renews until you cancel. Cancel any time from settings.`;

    expect(paywallStatusLine(offered, CLOCK)).toBe(line);
  });

  it("says when the verified card is charged", () => {
    const catalog: BillingCatalog = { enabled: true, prices: [] };

    expect(trialPaymentNote(catalog, { days: 7 }, CLOCK)).toBe(
      `${HANDLED_BY_STRIPE} Your card is verified now and charged on ${ENDS_ON}.`,
    );
    expect(trialPaymentNote(catalog, null, CLOCK)).toBe(HANDLED_BY_STRIPE);
  });

  it("points settings at the wall", () => {
    expect(planStatusLine(offered, "UTC")).toBe(
      "Start your free trial from the plan page.",
    );
  });
});

describe("a card backed trial", () => {
  const ENDS = "2026-10-27T00:00:00.000Z";
  const TRIALING = planOf({
    plan: "indie",
    entitled: true,
    trialing: true,
    subscribed: true,
    trialEndsAt: ENDS,
    renewsAt: ENDS,
    billingInterval: "month",
    cancelAtPeriodEnd: false,
  });
  const DECLINED =
    "Your trial ended, but the payment did not go through. Pay with another card or confirm it with your bank in the billing portal to start your plan.";

  it("names the price of the plan it turns into", () => {
    expect(trialPriceLabel(TRIALING)).toBe("$10 per month");
    expect(trialPriceLabel({ ...TRIALING, billingInterval: "year" })).toBe(
      "$100 per year",
    );
    expect(trialPriceLabel({ ...TRIALING, billingInterval: null })).toBeNull();
  });

  it("says when the trial ends and what it costs then", () => {
    expect(planStatusLine(TRIALING, "UTC")).toBe(
      `Trial until ${formatMomentDate(ENDS, "UTC")}, then $10 per month.`,
    );
    expect(paywallStatusLine(TRIALING, CLOCK)).toBe(
      `Your trial runs until ${formatMomentDate(ENDS, "UTC")}, then $10 per month. Change or cancel it in the billing portal.`,
    );
    expect(planAction(TRIALING, "ultimate")).toBe("change");
  });

  it("invents no price for an unknown interval", () => {
    expect(planStatusLine({ ...TRIALING, billingInterval: null }, "UTC")).toBe(
      `Trial until ${formatMomentDate(ENDS, "UTC")}.`,
    );
  });

  it("says a cancelled trial charges nothing", () => {
    const cancelled = { ...TRIALING, cancelAtPeriodEnd: true };
    const line = `Cancelled. Your trial ends on ${formatMomentDate(ENDS, "UTC")} and nothing is charged.`;

    expect(planStatusLine(cancelled, "UTC")).toBe(line);
    expect(paywallStatusLine(cancelled, CLOCK)).toBe(line);
  });

  it("sends an unpaid first charge to the portal to pay or confirm it", () => {
    const declined = planOf({
      plan: "free",
      entitled: false,
      subscribed: true,
      subscriptionStalled: true,
      trialChargeFailed: true,
      trialEndsAt: ENDS,
    });

    expect(planStatusLine(declined, "UTC")).toBe(DECLINED);
    expect(paywallStatusLine(declined, CLOCK)).toBe(DECLINED);
  });

  it("tells the owner in the account bar that the first payment did not go through", () => {
    const declined = planOf({ trialChargeFailed: true });

    expect(pausedNotice(declined, false)).toBe(DECLINED);
  });

  it("reads the paused bar only from a plan that is no longer entitled", () => {
    const declined = planOf({ entitled: false, trialChargeFailed: true });
    const cachedWhileTrialing = planOf({ entitled: true, trialing: true });

    expect(pausedPlanOf(declined)).toBe(declined);
    expect(pausedPlanOf(cachedWhileTrialing)).toBeUndefined();
    expect(pausedPlanOf(undefined)).toBeUndefined();
  });

  it("keeps the paused bar for every other unentitled workspace", () => {
    expect(pausedNotice(stalled, false)).toBe(COLLECTION_PAUSED);
    expect(pausedNotice(undefined, false)).toBe(COLLECTION_PAUSED);
  });

  it("asks a member to reach the owner even when the first payment did not go through", () => {
    const declined = planOf({ trialChargeFailed: true });

    expect(pausedNotice(declined, true)).toBe(
      `${COLLECTION_PAUSED} ${ASK_THE_OWNER}`,
    );
  });

  it("keeps the stalled sentence for a paying customer that once trialed", () => {
    expect(planStatusLine(stalled, "UTC")).not.toBe(DECLINED);
    expect(paywallStatusLine(stalled, CLOCK)).not.toBe(DECLINED);
  });

  it("counts down the banner and names the plan and its price", () => {
    expect(trialBannerLine(5, TRIALING, "UTC")).toBe(
      "Trial ends in 5 days, then Indie at $10 per month.",
    );
    expect(trialBannerLine(1, TRIALING, "UTC")).toBe(
      "Trial ends in 1 day, then Indie at $10 per month.",
    );
    expect(trialBannerLine(5, undefined, "UTC")).toBe("Trial ends in 5 days.");
    expect(
      trialBannerLine(5, { ...TRIALING, cancelAtPeriodEnd: true }, "UTC"),
    ).toBe(
      `Trial ends on ${formatMomentDate(ENDS, "UTC")}. Nothing will be charged.`,
    );
  });
});

describe("billing dates in the viewer's zone", () => {
  const LA = "America/Los_Angeles";
  const TRIAL_END = "2026-07-11T03:00:00.000Z";
  const LATE_UTC = "2026-07-10T11:00:00.000Z";
  const trialing = (endsAt: string) =>
    planOf({
      plan: "indie",
      trialing: true,
      trialEndsAt: endsAt,
      renewsAt: endsAt,
      billingInterval: "month",
    });
  const laClock = { now: NOW, timeZone: LA };

  it.each([
    [TRIAL_END, LA, "Jul 10, 2026"],
    [TRIAL_END, "UTC", "Jul 11, 2026"],
    [LATE_UTC, "Pacific/Kiritimati", "Jul 11, 2026"],
    [LATE_UTC, "UTC", "Jul 10, 2026"],
  ])("words a trial ending %s in %s as %s", (endsAt, zone, day) => {
    expect(planStatusLine(trialing(endsAt), zone)).toBe(
      `Trial until ${day}, then $10 per month.`,
    );
  });

  it("words the trial bar of a cancelled trial in the viewer's zone", () => {
    expect(
      trialBannerLine(
        5,
        { ...trialing(TRIAL_END), cancelAtPeriodEnd: true },
        LA,
      ),
    ).toBe("Trial ends on Jul 10, 2026. Nothing will be charged.");
  });

  it("words the wall's trial lines in the viewer's zone", () => {
    expect(paywallStatusLine(trialing(TRIAL_END), laClock)).toBe(
      "Your trial runs until Jul 10, 2026, then $10 per month. Change or cancel it in the billing portal.",
    );
    expect(
      paywallStatusLine(
        planOf({ trialEndsAt: TRIAL_END, entitled: false, subscribed: false }),
        laClock,
      ),
    ).toBe("Your trial ended on Jul 10, 2026. Your data is still here.");
  });

  it("words renewals, cancellations and switches in the viewer's zone", () => {
    const paid = planOf({ renewsAt: TRIAL_END });

    expect(planStatusLine(paid, LA)).toBe("Renews on Jul 10, 2026.");
    expect(planStatusLine({ ...paid, cancelAtPeriodEnd: true }, LA)).toBe(
      "Cancelled. Access continues until Jul 10, 2026.",
    );
    expect(
      paywallStatusLine({ ...paid, scheduledPlan: "ultimate" }, laClock),
    ).toBe("Your Indie plan switches to Ultimate on Jul 10, 2026.");
  });

  it.each([
    "America/Los_Angeles",
    "Europe/Warsaw",
    "Asia/Kathmandu",
    "Pacific/Kiritimati",
    "UTC",
  ])(
    "the wall and the sentences after checkout name the same day in %s",
    (timeZone) => {
      const now = new Date("2026-07-04T03:00:00.000Z");
      const offer = { days: 7 };
      const promised = trialEndLabel(offer, { now, timeZone });
      const trialEndsAt = trialEndsOn(offer, now).toISOString();

      expect(planStatusLine(trialing(trialEndsAt), timeZone)).toContain(
        promised,
      );
      expect(trialStartedToast(trialing(trialEndsAt), timeZone)).toContain(
        promised,
      );
    },
  );
});

describe("paymentNote", () => {
  const catalogOf = (over: Partial<BillingCatalog> = {}): BillingCatalog => ({
    enabled: true,
    prices: [],
    ...over,
  });

  it("names link as the merchant of record, never a seller, and the tax line under managed payments", () => {
    expect(paymentNote(catalogOf({ managedPayments: true }))).toBe(
      HANDLED_BY_LINK,
    );
    expect(HANDLED_BY_LINK).toContain(
      "Link, a Stripe affiliate and the merchant of record",
    );
    expect(HANDLED_BY_LINK).not.toMatch(/reseller|seller of record/);
    expect(HANDLED_BY_LINK).toContain("VAT");
    expect(HANDLED_BY_LINK).toContain("local currency");
  });

  it("keeps today's sentence when this business sells", () => {
    expect(paymentNote(catalogOf({ managedPayments: false }))).toBe(
      HANDLED_BY_STRIPE,
    );
    expect(paymentNote(catalogOf())).toBe(HANDLED_BY_STRIPE);
  });

  it("says checkout is off before it says who sells", () => {
    expect(
      paymentNote(catalogOf({ enabled: false, managedPayments: true })),
    ).toBe(CHECKOUT_UNCONFIGURED);
    expect(paymentNote(undefined)).toBe(CHECKOUT_UNCONFIGURED);
  });
});

describe("memberPlanLine", () => {
  it("tells a member of a paused workspace the data stays and the owner must act", () => {
    const line = memberPlanLine(lapsedTrial);

    expect(line).toContain("Collection is paused");
    expect(line).toContain("readable and exportable");
    expect(line).toContain("owner");
  });

  it("tells a member of a paying workspace that only the owner changes it", () => {
    expect(memberPlanLine(planOf())).toBe(
      "Only the workspace owner can change the plan or the payment method.",
    );
  });

  it("does not claim a pause before the plan has loaded", () => {
    expect(memberPlanLine(undefined)).not.toContain("paused");
  });
});

describe("suspensionNotice", () => {
  it("names the reason the operator recorded and what stays open", () => {
    expect(suspensionNotice("scraping the service")).toBe(
      "This workspace is suspended: scraping the service. Your data stays readable and exportable and billing stays open, but changes and the daily run are paused. Contact the operator of this instance to lift it.",
    );
  });

  it.each([null, undefined, "", "   "])(
    "says only that the workspace is suspended for the reason %j",
    (reason) => {
      expect(suspensionNotice(reason)).toMatch(
        /^This workspace is suspended\. Your data stays/,
      );
    },
  );

  it("does not double the full stop a reason ends with", () => {
    expect(suspensionNotice("Sustained abuse.")).toMatch(
      /^This workspace is suspended: Sustained abuse\. Your data stays/,
    );
  });
});

describe("confirmEmailParts", () => {
  const sentence = (offered: boolean) => {
    const { before, address, after } = confirmEmailParts(
      "owner@example.com",
      offered,
    );
    return `${before}${address}${after}`;
  };

  it("names the address and the trial it leads to", () => {
    expect(sentence(true)).toBe(
      "Thank you for registering. We sent a link to owner@example.com. Open it to continue to your free trial.",
    );
  });

  it("names the address alone when no trial follows", () => {
    expect(sentence(false)).toBe(
      "Thank you for registering. We sent a link to owner@example.com. Open it to continue.",
    );
  });

  it("sets the address apart from the sentence around it", () => {
    expect(confirmEmailParts("owner@example.com", true).address).toBe(
      "owner@example.com",
    );
  });
});

describe("the wall around the checkout", () => {
  const ENDS_ON = formatMomentDate("2026-10-29T12:00:00.000Z", "UTC");

  it("names the trial end, the free days and how to cancel", () => {
    expect(trustLines({ days: 7 }, CLOCK)).toEqual([
      `No risk: cancel before ${ENDS_ON} and nothing is charged`,
      "Pay nothing for the first 7 days",
      "Cancel any time from settings",
    ]);
  });

  it("names the trial end on the bar", () => {
    expect(Object.values(trialBarParts({ days: 7 }, CLOCK)).join("")).toBe(
      `Your 7 day trial is 100% free, ending ${ENDS_ON}. Cancel any time from settings.`,
    );
  });

  it("splits the bar sentence so the promise and the date stand alone", () => {
    expect(trialBarParts({ days: 7 }, CLOCK)).toEqual({
      before: "Your 7 day trial is ",
      free: "100% free",
      middle: ", ending ",
      endsOn: trialEndLabel({ days: 7 }, CLOCK),
      after: ". Cancel any time from settings.",
    });
  });

  it("names the day the viewer's time zone shows, as checkout does", () => {
    const lateInTheUtcDay = new Date("2026-11-06T23:12:00.000Z");

    expect(
      trialEndLabel(
        { days: 7 },
        { now: lateInTheUtcDay, timeZone: "Europe/Warsaw" },
      ),
    ).toBe("Nov 14, 2026");
    expect(
      trialEndLabel({ days: 7 }, { now: lateInTheUtcDay, timeZone: "UTC" }),
    ).toBe("Nov 13, 2026");
    expect(
      trialEndLabel(
        { days: 7 },
        { now: lateInTheUtcDay, timeZone: "America/Los_Angeles" },
      ),
    ).toBe("Nov 13, 2026");
  });

  it("keeps the emphasised parts free of edge spaces", () => {
    const { free, endsOn } = trialBarParts({ days: 7 }, CLOCK);
    expect(free).toBe(free.trim());
    expect(endsOn).toBe(endsOn.trim());
  });

  it("names a plan card by its plan and price", () => {
    expect(planCardLabel("indie", "month", "trial")).toBe(
      "Indie, $10 per month",
    );
    expect(planCardLabel("ultimate", "year", "current")).toBe(
      "Ultimate, $990 per year, current plan",
    );
  });

  it("reads the annual saving from the plan prices", () => {
    expect(savingPercent("indie")).toBe(17);
    expect(savingPercent("ultimate")).toBe(17);
  });
});

describe("the plan cards", () => {
  it("names the two limits that tell the plans apart", () => {
    expect(planHighlights("indie")).toEqual([
      "5 apps",
      "1,000 keyword markets",
    ]);
    expect(planHighlights("ultimate")).toEqual([
      "50 apps",
      "10,000 keyword markets",
    ]);
  });

  it("names an unlimited limit instead of counting zero", () => {
    expect(limitHighlights({ apps: null, keywordMarkets: 1 })).toEqual([
      "Unlimited apps",
      "1 keyword market",
    ]);
  });

  it("titles the features after the selected plan", () => {
    expect(featuresTitle("indie")).toBe("What Indie includes");
    expect(featuresTitle("ultimate")).toBe("What Ultimate includes");
  });
});

describe("planOnSale", () => {
  const offered = planOf({
    plan: "free",
    entitled: false,
    subscribed: false,
    trialOffer: { days: 7 },
  });
  const selling: BillingCatalog = { enabled: true, prices: [] };
  const unconfigured: BillingCatalog = { enabled: false, prices: [] };

  it("keeps the trial offer while checkout can start it", () => {
    expect(planOnSale(offered, selling)).toBe(offered);
    expect(sellingTrial(selling)).toBe(true);
  });

  it("drops the trial offer where checkout is not configured", () => {
    const shown = planOnSale(offered, unconfigured);

    expect(shown?.trialOffer).toBeNull();
    expect(paywallHeading(shown)).toBe("Keep optimizing without limits");
    expect(paywallStatusLine(shown, CLOCK)).not.toContain("$0");
    expect(sellingTrial(unconfigured)).toBe(false);
  });

  it("keeps the trial offer while the catalog is loading or has failed", () => {
    expect(planOnSale(offered, undefined)).toBe(offered);
    expect(paywallHeading(planOnSale(offered, undefined))).toBe(
      "Start your 7 day free trial",
    );
    expect(sellingTrial(undefined)).toBe(true);
  });
});
