import type {
  ActionItem,
  ActionRule,
  ActionStatus,
  KeywordAddUncoveredEvidence,
  MetadataField,
} from "@asobeast/shared";
import { ACTION_RULES } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  actionDetailHref,
  actionHref,
  actionLinkLabel,
  actionSection,
  workbenchDraftLink,
} from "./action-links";
import { ACTIONS } from "../../../e2e/fixtures.mts";
import { actionItem } from "./action-test-item";

const HREF: Record<ActionRule, string> = {
  "keyword.add_uncovered": "/apps/app-1/metadata?market=us&keyword=kw-1",
  "keyword.defend": "/apps/app-1/keywords?country=us&serp=kw-1",
  "keyword.prune": "/apps/app-1/keywords?country=us&sort=position",
  "rank.investigate_drop": "/apps/app-1/changes?market=us&country=us",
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
  "listing.cpp_underperforms": "/apps/app-1?market=us#product-pages",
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

  it("opens the keyword itself when its type needs an answer", () => {
    const uncovered = ACTIONS.find((item) => item.id === "act-uncovered");
    if (uncovered?.evidence?.rule !== "keyword.add_uncovered") {
      throw new Error("fixture");
    }

    expect(
      actionHref({
        ...uncovered,
        scope: { ...actionItem().scope, country: "tr" },
        evidence: { ...uncovered.evidence, blockedBy: ["possible-brand"] },
      }),
    ).toBe("/apps/app-1/keywords?country=tr&keyword=kw-1");
  });

  it("offers to fix an action, or only to open the page while it waits", () => {
    const uncovered = ACTIONS.find((item) => item.id === "act-uncovered")!;

    expect(actionLinkLabel(uncovered)).toBe("Fix it in Metadata");
    expect(
      actionLinkLabel({
        ...uncovered,
        evidence: {
          ...uncovered.evidence,
          blockedBy: ["ads-claim"],
        } as ActionItem["evidence"],
      }),
    ).toBe("Open Metadata");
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

describe("workbenchDraftLink", () => {
  const placed = (
    placements: KeywordAddUncoveredEvidence["placements"],
    advice: Partial<KeywordAddUncoveredEvidence> = {},
    status: ActionStatus = "OPEN",
  ) =>
    actionItem({
      status,
      scope: { store: "GOOGLE_PLAY", country: "de" },
      evidence: {
        rule: "keyword.add_uncovered",
        opportunity: 66,
        traffic: 6,
        difficulty: 4,
        volume: 62,
        relevance: 80,
        latestPosition: null,
        indexedFields: ["title", "shortDescription", "description"],
        uncoveredFields: ["title", "shortDescription", "description"],
        keywordFieldCharsFree: null,
        scoreProvenance: null,
        placements,
        ...advice,
      },
    });

  it("drafts a phrase whole when its words do not read well alone", () => {
    const drafted = (field: MetadataField, needs: number, free: number) => {
      const item = placed([
        { field, words: "do list", needs, free, room: true },
      ]);
      const link = workbenchDraftLink({
        ...item,
        scope: { ...item.scope, keywordText: "to do list" },
      });
      return new URL(link ?? "", "https://x.test").searchParams.get("draftAdd");
    };

    expect(drafted("subtitle", 8, 11)).toBe("to do list");
    expect(drafted("subtitle", 8, 10)).toBe("do list");
    expect(drafted("keywordField", 8, 40)).toBe("do list");
  });

  it("links a placement with room", () => {
    expect(
      workbenchDraftLink(
        placed([
          {
            field: "description",
            words: "photo & video",
            needs: 14,
            free: 2800,
            room: true,
          },
        ]),
      ),
    ).toBe(
      "/apps/app-1/metadata?market=de&mode=draft&draftField=description&draftAdd=photo+%26+video",
    );
  });

  it("links the first placement with room", () => {
    expect(
      workbenchDraftLink(
        placed([
          { field: "title", words: "photo", needs: 6, free: 2, room: false },
          {
            field: "shortDescription",
            words: "photo",
            needs: 6,
            free: 40,
            room: true,
          },
        ]),
      ),
    ).toContain("draftField=shortDescription");
  });

  it("no link without room", () => {
    expect(
      workbenchDraftLink(
        placed([
          { field: "title", words: "photo", needs: 6, free: 2, room: false },
        ]),
      ),
    ).toBeNull();
  });

  it("no link while the keyword is held", () => {
    expect(
      workbenchDraftLink(
        placed(
          [
            {
              field: "description",
              words: "photo",
              needs: 6,
              free: 40,
              room: true,
            },
          ],
          { heldBy: "serp.hold_volatile" },
        ),
      ),
    ).toBeNull();
  });

  const roomy = [
    {
      field: "description" as const,
      words: "photo",
      needs: 6,
      free: 40,
      room: true,
    },
  ];

  it("links a snoozed action", () => {
    expect(workbenchDraftLink(placed(roomy, {}, "SNOOZED"))).not.toBeNull();
  });

  it.each(["DONE", "DISMISSED", "RESOLVED"] as const)(
    "no link for a %s action",
    (status) => {
      expect(workbenchDraftLink(placed(roomy, {}, status))).toBeNull();
    },
  );

  it("no link for an action without placements", () => {
    expect(workbenchDraftLink(placed(undefined))).toBeNull();
    expect(
      workbenchDraftLink(actionItem({ rule: "keyword.prune", evidence: null })),
    ).toBeNull();
  });
});
