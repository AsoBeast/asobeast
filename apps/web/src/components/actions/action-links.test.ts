import type { ActionRule } from "@asobeast/shared";
import { ACTION_RULES } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { actionDetailHref, actionHref, actionSection } from "./action-links";
import { actionItem } from "./action-test-item";

const HREF: Record<ActionRule, string> = {
  "keyword.add_uncovered": "/apps/app-1/metadata?market=us&keyword=kw-1",
  "keyword.defend": "/apps/app-1/keywords?country=us&serp=kw-1",
  "keyword.prune": "/apps/app-1/keywords?country=us&sort=position",
  "rank.investigate_drop": "/apps/app-1/changes",
  "serp.hold_volatile": "/apps/app-1/keywords?country=us&sort=volatility",
  "audit.fix_factor": "/apps/app-1/audit",
  "reviews.investigate_theme": "/apps/app-1/reviews?score=1",
  "market.improve_country": "/apps/app-1/keywords?country=us",
  "keyword.push_to_top10": "/apps/app-1/metadata?market=us&keyword=kw-1",
  "metadata.fix_lint": "/apps/app-1/metadata?market=us",
  "rank.investigate_unexplained_drop": "/apps/app-1/keywords?country=us",
  "competitor.investigate_overtake": "/apps/app-1/competitors",
  "reviews.investigate_rating_decline": "/apps/app-1/reviews",
  "reviews.reply_negative":
    "/apps/app-1/reviews?replyState=needs_reply&sort=lowest",
  "listing.ship_update": "/apps/app-1/audit",
  "conversion.investigate_drop": "/apps/app-1?market=us",
  "listing.cpp_underperforms": "/apps/app-1?market=us",
};

describe("actionHref", () => {
  it.each(ACTION_RULES.map((rule) => [rule, HREF[rule]] as const))(
    "links %s to %s",
    (rule, href) => {
      expect(actionHref(actionItem({ rule }))).toBe(href);
    },
  );

  it("opens the metadata of the market the action belongs to", () => {
    const scope = { country: "tr" };

    expect(actionHref(actionItem({ scope }))).toBe(
      "/apps/app-1/metadata?market=tr&keyword=kw-1",
    );
    expect(actionHref(actionItem({ rule: "metadata.fix_lint", scope }))).toBe(
      "/apps/app-1/metadata?market=tr",
    );
    expect(
      actionHref(actionItem({ rule: "keyword.push_to_top10", scope })),
    ).toBe("/apps/app-1/metadata?market=tr&keyword=kw-1");
  });

  it("drops the keyword parameters when the action has no keyword", () => {
    const scope = { keywordId: null, keywordText: null };

    expect(actionHref(actionItem({ scope }))).toBe(
      "/apps/app-1/metadata?market=us",
    );
    expect(actionHref(actionItem({ rule: "keyword.defend", scope }))).toBe(
      "/apps/app-1/keywords?country=us",
    );
  });
});

describe("actionSection", () => {
  it("names the section a link opens", () => {
    expect(actionSection("/apps/app-1/metadata?keyword=kw-1")).toBe("Metadata");
    expect(actionSection("/apps/app-1/reviews?score=1")).toBe("Reviews");
    expect(actionSection("/apps/app-1/competitors")).toBe("Competitors");
  });

  it("falls back to the app for an unknown section", () => {
    expect(actionSection("/apps/app-1/setup")).toBe("the app");
  });
});

describe("actionDetailHref", () => {
  it("opens the action in its app's Action Center", () => {
    expect(actionDetailHref("app-1", "act-1")).toBe(
      "/apps/app-1/actions?action=act-1",
    );
  });
});
