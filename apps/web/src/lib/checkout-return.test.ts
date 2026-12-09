import { describe, expect, it } from "vitest";
import {
  checkoutReturned,
  pageReturnedFromCheckout,
  checkoutSessionId,
  searchOf,
  trialStartedToast,
  urlWithoutCheckout,
} from "./checkout-return";
import type { AccountPlan } from "@asobeast/shared";
import { formatMomentDate } from "./format";

describe("searchOf", () => {
  it("reads the query of a requested path", () => {
    expect(searchOf("/?checkout=complete&session_id=cs_1")).toBe(
      "?checkout=complete&session_id=cs_1",
    );
  });

  it("answers nothing for a path without a query or no path at all", () => {
    expect(searchOf("/settings")).toBe("");
    expect(searchOf(null)).toBe("");
  });
});

describe("checkoutReturned", () => {
  it("recognises the return Stripe sends the customer back with", () => {
    expect(checkoutReturned("?checkout=complete")).toBe(true);
  });

  it("ignores a page nobody reached from checkout", () => {
    expect(checkoutReturned("")).toBe(false);
    expect(checkoutReturned("?tab=plan")).toBe(false);
  });

  it("ignores a checkout the customer abandoned", () => {
    expect(checkoutReturned("?checkout=cancelled")).toBe(false);
  });
});

describe("pageReturnedFromCheckout", () => {
  it("recognises the return in the search params a page receives", () => {
    expect(pageReturnedFromCheckout({ checkout: "complete" })).toBe(true);
  });

  it("reads a repeated marker the way the browser does, by its first value", () => {
    expect(
      pageReturnedFromCheckout({ checkout: ["complete", "cancelled"] }),
    ).toBe(true);
    expect(
      pageReturnedFromCheckout({ checkout: ["cancelled", "complete"] }),
    ).toBe(false);
  });

  it("ignores a page opened without the marker or with another value", () => {
    expect(pageReturnedFromCheckout({})).toBe(false);
    expect(pageReturnedFromCheckout({ checkout: "cancelled" })).toBe(false);
  });
});

describe("checkoutSessionId", () => {
  it("reads the session stripe substituted into the return", () => {
    expect(checkoutSessionId("?checkout=complete&session_id=cs_test_1")).toBe(
      "cs_test_1",
    );
  });

  it("answers nothing for a return that carries no session", () => {
    expect(checkoutSessionId("?checkout=complete")).toBeUndefined();
  });

  it("answers nothing for an empty session, which the api would refuse", () => {
    expect(checkoutSessionId("?checkout=complete&session_id=")).toBeUndefined();
  });
});

describe("urlWithoutCheckout", () => {
  it("strips both checkout parameters and keeps the rest", () => {
    expect(
      urlWithoutCheckout(
        "/settings",
        "?tab=plan&checkout=complete&session_id=cs_test_1",
      ),
    ).toBe("/settings?tab=plan");
  });

  it("drops the marker so a reload does not reconcile again", () => {
    expect(urlWithoutCheckout("/settings", "?checkout=complete")).toBe(
      "/settings",
    );
  });

  it("keeps every other parameter the page was opened with", () => {
    expect(urlWithoutCheckout("/settings", "?checkout=complete&tab=plan")).toBe(
      "/settings?tab=plan",
    );
  });

  it("leaves a url that never carried the marker alone", () => {
    expect(urlWithoutCheckout("/settings", "?tab=plan")).toBe(
      "/settings?tab=plan",
    );
  });
});

describe("trialStartedToast", () => {
  const RENEWS = "2026-10-29T12:00:00.000Z";
  const planOf = (over: Partial<AccountPlan>) =>
    ({ trialing: true, renewsAt: RENEWS, ...over }) as AccountPlan;

  it("names the first charge of a trial that started", () => {
    expect(trialStartedToast(planOf({}), "UTC")).toBe(
      `Your free trial has started. The first charge is on ${formatMomentDate(RENEWS, "UTC")}.`,
    );
  });

  it("names the first charge in the viewer's zone", () => {
    expect(
      trialStartedToast(
        planOf({ renewsAt: "2026-07-11T03:00:00.000Z" }),
        "America/Los_Angeles",
      ),
    ).toBe("Your free trial has started. The first charge is on Jul 10, 2026.");
  });

  it("says nothing for a purchase or a plan without a renewal", () => {
    expect(trialStartedToast(planOf({ trialing: false }), "UTC")).toBeNull();
    expect(trialStartedToast(planOf({ renewsAt: null }), "UTC")).toBeNull();
  });
});
