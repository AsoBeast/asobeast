import { describe, expect, it } from "vitest";
import {
  billingReturnOf,
  checkoutSessionId,
  pageReturnedFromBilling,
  returnedFromBilling,
  searchOf,
  trialStartedToast,
  urlWithoutReturn,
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

describe("billingReturnOf", () => {
  it("tells a finished checkout from the billing portal", () => {
    expect(billingReturnOf("?checkout=complete")).toBe("complete");
    expect(billingReturnOf("?tab=plan&checkout=portal")).toBe("portal");
  });

  it("ignores a page nobody reached from stripe", () => {
    expect(billingReturnOf("")).toBeNull();
    expect(billingReturnOf("?tab=plan")).toBeNull();
  });

  it("ignores a checkout the customer abandoned and an unknown marker", () => {
    expect(billingReturnOf("?checkout=cancelled")).toBeNull();
    expect(billingReturnOf("?checkout=toString")).toBeNull();
  });
});

describe("returnedFromBilling", () => {
  it("recognises both returns and nothing else", () => {
    expect(returnedFromBilling("?checkout=complete")).toBe(true);
    expect(returnedFromBilling("?checkout=portal")).toBe(true);
    expect(returnedFromBilling("?checkout=cancelled")).toBe(false);
  });
});

describe("pageReturnedFromBilling", () => {
  it("recognises both returns in the search params a page receives", () => {
    expect(pageReturnedFromBilling({ checkout: "complete" })).toBe(true);
    expect(pageReturnedFromBilling({ checkout: "portal" })).toBe(true);
  });

  it("reads a repeated marker the way the browser does, by its first value", () => {
    expect(
      pageReturnedFromBilling({ checkout: ["complete", "cancelled"] }),
    ).toBe(true);
    expect(
      pageReturnedFromBilling({ checkout: ["cancelled", "complete"] }),
    ).toBe(false);
  });

  it("ignores a page opened without the marker or with another value", () => {
    expect(pageReturnedFromBilling({})).toBe(false);
    expect(pageReturnedFromBilling({ checkout: "cancelled" })).toBe(false);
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

  it("answers nothing for a portal return whose address has a session of its own", () => {
    expect(
      checkoutSessionId("?session_id=own&checkout=portal"),
    ).toBeUndefined();
  });

  it("answers nothing for an empty session, which the api would refuse", () => {
    expect(checkoutSessionId("?checkout=complete&session_id=")).toBeUndefined();
  });
});

describe("urlWithoutReturn", () => {
  const settings = (search: string, hash = "") =>
    urlWithoutReturn({ pathname: "/settings", search, hash });

  it("strips both checkout parameters and keeps the rest", () => {
    expect(settings("?tab=plan&checkout=complete&session_id=cs_test_1")).toBe(
      "/settings?tab=plan",
    );
  });

  it("drops the marker so a reload does not reconcile again", () => {
    expect(settings("?checkout=complete")).toBe("/settings");
    expect(settings("?checkout=portal")).toBe("/settings");
  });

  it("keeps every other parameter the page was opened with", () => {
    expect(settings("?checkout=complete&tab=plan")).toBe("/settings?tab=plan");
  });

  it("keeps the section the address names", () => {
    expect(settings("?checkout=portal", "#plan")).toBe("/settings#plan");
    expect(settings("?tab=plan&checkout=portal", "#plan")).toBe(
      "/settings?tab=plan#plan",
    );
  });

  it("leaves a url that never carried the marker alone", () => {
    expect(settings("?tab=plan")).toBe("/settings?tab=plan");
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
