import type { ActionEvidence, ActionRule } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { phraseText } from "@/lib/moment-phrase";
import { ACTIONS } from "../../../e2e/fixtures.mts";
import { evidenceSections } from "./evidence-sections";

function evidenceOf(id: string): ActionEvidence {
  const evidence = ACTIONS.find((item) => item.id === id)?.evidence;
  if (!evidence) throw new Error(`no evidence for ${id}`);
  return evidence;
}

const factValues = (evidence: ActionEvidence, zone = "UTC") =>
  Object.fromEntries(
    evidenceSections(evidence).facts.map((fact) => [
      fact.label,
      phraseText([fact.value], zone, "12h"),
    ]),
  );

const lists = (evidence: ActionEvidence) =>
  Object.fromEntries(
    evidenceSections(evidence).lists.map((list) => [
      list.label,
      list.items.map((item) =>
        item.detail ? `${item.text} ${item.detail}` : item.text,
      ),
    ]),
  );

describe("evidenceSections", () => {
  it.each([
    [3, "30"],
    [4.26, "43"],
    [0, "0"],
    [null, "—"],
  ])(
    "shows a stored difficulty of %s on the scale of the keyword pages",
    (difficulty, shown) => {
      const evidence = Object.assign({}, evidenceOf("act-uncovered"), {
        difficulty,
      });

      expect(factValues(evidence).Difficulty).toBe(shown);
    },
  );

  it("adds when a lasting drop was first reported", () => {
    const seenAt = "2026-10-14T03:00:00.000Z";
    for (const id of ["act-slide", "act-conversion", "act-decline"]) {
      const evidence = evidenceOf(id);
      const lasting = Object.assign({}, evidence, { since: "2026-10-06" });
      const sinceOf = (shown: ActionEvidence, at?: string) =>
        evidenceSections(shown, at).facts.find(
          (fact) => fact.label === "Reported since",
        )?.value;

      expect(sinceOf(lasting, seenAt)).toBe("Oct 6, 2026");
      expect(
        sinceOf(Object.assign({}, evidence, { since: "2026-10-14" }), seenAt),
      ).toBe(undefined);
      expect(sinceOf(evidence, seenAt)).toBe(undefined);
      expect(sinceOf(lasting)).toBe(undefined);
    }
  });

  it("compares a lasting conversion drop with its recorded baseline", () => {
    const evidence = evidenceOf("act-conversion");
    const comparedOf = (at?: string) =>
      evidenceSections(
        Object.assign({}, evidence, { since: "2026-10-06" }),
        at,
      ).facts.find((fact) => fact.label === "Compared")?.value;

    expect(comparedOf("2026-10-14T03:00:00.000Z")).toMatch(
      /^last \d+ days against the recorded \d+ day baseline$/,
    );
    expect(comparedOf()).toMatch(/^last \d+ days against the \d+ before$/);
  });

  it("shows the product page views a page action was judged on", () => {
    const evidence: ActionEvidence = {
      rule: "listing.cpp_underperforms",
      country: "us",
      pageTitle: "Summer sale",
      windowDays: 14,
      pageUniqueImpressions: 0,
      pageViews: 200,
      pageConversion: 0.05,
      defaultConversion: 0.25,
      ratio: 0.2,
    };

    expect(factValues(evidence)).toMatchObject({
      "Product page views": "200",
    });
    expect(factValues(evidence)).not.toHaveProperty("Unique impressions");
  });

  it("grades the opportunity of an uncovered keyword and lists its fields", () => {
    const evidence = evidenceOf("act-uncovered");
    const { facts } = evidenceSections(evidence);

    expect(factValues(evidence)).toMatchObject({
      Opportunity: "66.5",
      Volume: "62",
      "Keyword field free": "18",
    });
    expect(facts.find((fact) => fact.label === "Opportunity")?.grade).toEqual({
      metric: "opportunity",
      value: 66.5,
    });
    expect(lists(evidence)["Uncovered in"]).toEqual([
      "Title",
      "Subtitle",
      "Keyword field",
    ]);
  });

  it.each([
    { latestPosition: null, latestDepth: null, shown: "Not checked yet" },
    { latestPosition: null, latestDepth: 200, shown: ">200" },
    { latestPosition: null, latestDepth: 100, shown: ">100" },
    { latestPosition: 14, latestDepth: 200, shown: "14" },
    { latestPosition: null, latestDepth: undefined, shown: ">200" },
  ])(
    "shows $shown as the latest position of an uncovered keyword checked to $latestDepth",
    ({ latestPosition, latestDepth, shown }) => {
      const evidence = {
        ...evidenceOf("act-uncovered"),
        latestPosition,
        latestDepth,
      } as ActionEvidence;

      expect(factValues(evidence)["Latest position"]).toBe(shown);
    },
  );

  it("lists the entrants of a defended keyword with their positions", () => {
    const evidence = evidenceOf("act-defend");

    expect(factValues(evidence)["Your position"]).toBe("6");
    expect(lists(evidence)["New in the top 10"]).toEqual([
      "Rival Habits #3",
      "Streaks Pro #5 · competitor",
    ]);
  });

  it("states how a pruned keyword ranked and what pruning saves", () => {
    const evidence = evidenceOf("act-prune");

    expect(factValues(evidence)).toMatchObject({
      "Ranked days": "0",
      "Checked days": "40",
    });
    expect(evidenceSections(evidence).lists).toEqual([]);
  });

  it("names the results the store listed", () => {
    const evidence = evidenceOf("act-prune");
    if (evidence.rule !== "keyword.prune") throw new Error(evidence.rule);

    expect(factValues({ ...evidence, checkedDepth: 30 })).toMatchObject({
      "Results the store listed": "30",
    });
    expect(factValues(evidence)).not.toHaveProperty("Results the store listed");
    expect(factValues({ ...evidence, checkedDepth: 200 })).not.toHaveProperty(
      "Results the store listed",
    );
  });

  it("reads a keyword never found as beyond the results the store listed", () => {
    const evidence = evidenceOf("act-prune");
    if (evidence.rule !== "keyword.prune") throw new Error(evidence.rule);
    const neverFound = { ...evidence, bestPosition: null };

    expect(
      factValues({ ...neverFound, checkedDepth: 30 })["Best position"],
    ).toBe(">30");
    expect(factValues(neverFound)["Best position"]).toBe(">200");
  });

  it("keeps instance utilization out of a pruned keyword's evidence", () => {
    const evidence = evidenceOf("act-prune");

    expect(factValues(evidence)).toHaveProperty("Requests saved per day");
    expect(factValues(evidence)).not.toHaveProperty("Budget utilization");
  });

  it("lists the changed fields and the keywords that fell after a drop", () => {
    const evidence = evidenceOf("act-drop");
    const sections = evidenceSections(evidence);

    expect(lists(evidence)["Changed fields"]).toEqual(["Title"]);
    expect(
      sections.lists
        .find((list) => list.label === "Keywords that fell")
        ?.items.every((item) => item.tone === "down"),
    ).toBe(true);
  });

  it("writes the visibility of a drop with one decimal on both sides", () => {
    const evidence = evidenceOf("act-drop");
    if (evidence.rule !== "rank.investigate_drop") throw new Error("fixture");

    expect(
      factValues({
        ...evidence,
        visibilityBefore: 40,
        visibilityAfter: 32.5,
        visibilityDelta: 7.5,
      }),
    ).toMatchObject({
      "Visibility before": "40.0",
      "Visibility after": "32.5",
      "Visibility delta": "7.5",
    });
  });

  it("lists the rules a volatile result holds back", () => {
    const evidence = evidenceOf("act-volatile");
    if (evidence.rule !== "serp.hold_volatile") throw new Error("fixture");
    const held = evidenceSections({
      ...evidence,
      dampenedRules: ["keyword.defend"] as ActionRule[],
    });

    expect(held.lists).toEqual([
      { label: "Rules held back", items: [{ text: "Keywords to defend" }] },
    ]);
  });

  it("grades the overall audit and lists the checks to fix", () => {
    const evidence = evidenceOf("act-audit");
    const { facts } = evidenceSections(evidence);

    expect(factValues(evidence)).toMatchObject({ Score: "3 of 10" });
    expect(facts.find((fact) => fact.label === "Overall audit")?.grade).toEqual(
      { metric: "audit", value: 61 },
    );
    expect(lists(evidence)["Checks to fix"]).toEqual(["Screenshot count fail"]);
  });

  it("counts the mentions of a review theme", () => {
    expect(factValues(evidenceOf("act-reviews"))).toMatchObject({
      Theme: "crashes on launch",
      Mentions: "9",
      "Sample reviews": "2",
    });
  });

  it("compares the market with the home market", () => {
    expect(factValues(evidenceOf("act-market"))).toMatchObject({
      Market: "DE",
      "Home market": "US",
      Gap: "26.5",
    });
  });

  it("grades the position of a keyword near the top 10 and names its fields", () => {
    const evidence = evidenceOf("act-push");
    const { facts } = evidenceSections(evidence);

    expect(factValues(evidence)).toMatchObject({
      "Latest position": "12",
      "Best position": "11",
      "Days in band": "6 of 7",
      Volume: "54",
      Relevance: "80",
      Opportunity: "41.5",
    });
    expect(
      facts.find((fact) => fact.label === "Latest position")?.grade,
    ).toEqual({ metric: "position", value: 12 });
    expect(lists(evidence)).toEqual({
      "Covered only by": ["Keyword field"],
      "Strong fields": ["Title", "Subtitle"],
    });
  });

  it("lists the keywords a competitor passed you on after its change", () => {
    const evidence = evidenceOf("act-overtake");

    expect(factValues(evidence)).toMatchObject({
      Competitor: "Tomato Focus",
      "New title": "Tomato Focus: Habit Tracker",
      "New subtitle": "—",
      "Keywords passed": "2",
    });
    expect(lists(evidence)).toEqual({
      "Changed fields": ["Title"],
      "Keywords they passed you on": [
        "habit tracker you 6 → 9, them 14 → 4 · in their new text",
        "streak counter you 8 → 11, them 12 → 7",
      ],
    });
  });

  it("grades the recent review average against the earlier one", () => {
    const evidence = evidenceOf("act-decline");
    const { facts } = evidenceSections(evidence);

    expect(factValues(evidence)).toMatchObject({
      "Recent average": "3.5",
      "Earlier average": "4.5",
      Drop: "1.0",
      "Recent reviews": "8 in 14 days",
      "Negative share": "25%",
    });
    expect(
      facts.find((fact) => fact.label === "Recent average")?.grade,
    ).toEqual({ metric: "rating", value: 3.5 });
  });

  it("shows the latest version only when it is not the named release", () => {
    const attributed = evidenceOf("act-decline");
    if (attributed.rule !== "reviews.investigate_rating_decline") {
      throw new Error("not a decline");
    }
    const unattributed = { ...attributed };
    delete unattributed.release;

    expect(factValues(attributed)).not.toHaveProperty("Latest version");
    expect(factValues({ ...attributed, latestVersion: "4.2.1" })).toMatchObject(
      { "Latest version": "4.2.1" },
    );
    expect(factValues(unattributed)).toMatchObject({
      "Latest version": "4.2.0",
    });
  });

  it("names the release and the markets a rating drop follows", () => {
    const attributed = evidenceOf("act-decline");

    expect(factValues(attributed)).toMatchObject({
      Release: "4.2.0 on Jul 20, 2026",
      "Low reviews on the release": "40%",
    });
    expect(lists(attributed)).toEqual({
      "Also fell in": ["Germany 4.6 → 4.2", "France 4.5 → 4.4"],
    });
  });

  it("leaves out the release and markets a decline does not have", () => {
    const attributed = evidenceOf("act-decline");
    if (attributed.rule !== "reviews.investigate_rating_decline") {
      throw new Error("not a decline");
    }
    const evidence = { ...attributed };
    delete evidence.release;
    delete evidence.markets;
    const withRelease = {
      ...evidence,
      release: { version: "4.2.0", releasedOn: "2026-07-20", lowShare: null },
    };

    expect(factValues(evidence)).not.toHaveProperty("Release");
    expect(factValues(withRelease)).not.toHaveProperty(
      "Low reviews on the release",
    );
    expect(lists(evidence)).toEqual({});
  });

  it("writes both review averages with one decimal", () => {
    const evidence = evidenceOf("act-decline");
    if (evidence.rule !== "reviews.investigate_rating_decline") {
      throw new Error("not a decline");
    }

    expect(
      factValues({ ...evidence, recentAverage: 3, baselineAverage: 4 }),
    ).toMatchObject({ "Recent average": "3.0", "Earlier average": "4.0" });
  });

  it("states how many low reviews wait for a reply and the reply rate", () => {
    const evidence = evidenceOf("act-reply");

    expect(factValues(evidence)).toMatchObject({
      Unanswered: "3",
      "Checked for a reply": "4",
      "Reply rate": "25%",
      Window: "14 days",
    });
    if (evidence.rule !== "reviews.reply_negative") throw new Error("fixture");
    expect(
      factValues({ ...evidence, replyRate: null, oldestUnansweredAt: null }),
    ).toMatchObject({ "Reply rate": "—", "Oldest unanswered": "—" });
  });

  it.each([
    ["America/Los_Angeles", "2026-07-11T03:00:00.000Z", "Jul 10, 2026"],
    ["Pacific/Kiritimati", "2026-07-10T11:00:00.000Z", "Jul 11, 2026"],
  ])("dates the review and store update facts in %s", (zone, at, day) => {
    const reply = evidenceOf("act-reply");
    const stale = evidenceOf("act-stale");
    if (reply.rule !== "reviews.reply_negative") throw new Error("fixture");
    if (stale.rule !== "listing.ship_update") throw new Error("fixture");

    expect(
      factValues({ ...reply, oldestUnansweredAt: at }, zone),
    ).toMatchObject({ "Oldest unanswered": day });
    expect(factValues({ ...stale, storeUpdatedAt: at }, zone)).toMatchObject({
      "Last store update": day,
    });
  });

  it("compares the listing age with the competitor median", () => {
    const evidence = evidenceOf("act-stale");
    if (evidence.rule !== "listing.ship_update") throw new Error("fixture");

    expect(factValues(evidence)).toMatchObject({
      "Days since update": "142",
      Version: "3.1.0",
      "Competitor median": "25 days",
      "Competitors compared": "3",
    });
    expect(
      factValues({ ...evidence, competitorMedianDays: null })[
        "Competitor median"
      ],
    ).toBe("—");
    expect(evidenceSections(evidence).summary).toBe(
      "The store last showed an update 142 days ago, against a competitor median of 25 days.",
    );

    const fresh = { ...evidence, competitorMedianDays: 1 };
    expect(factValues(fresh)["Competitor median"]).toBe("1 day");
    expect(evidenceSections(fresh).summary).toContain("median of 1 day.");
  });

  it("lists the keywords that fell with no change of yours", () => {
    const evidence = evidenceOf("act-slide");

    expect(factValues(evidence)).toMatchObject({
      Market: "US",
      "Visibility before": "40.0",
      "Visibility after": "32.5",
      "Visibility delta": "7.5",
      "Your last change": "—",
    });
    expect(lists(evidence)["Keywords that fell"]).toEqual([
      "streak counter 8 → 17",
    ]);
  });

  it("counts the characters of a field with a text problem and lists its problems", () => {
    const evidence = evidenceOf("act-lint");
    if (evidence.rule !== "metadata.fix_lint") throw new Error("fixture");
    const withEmoji: ActionEvidence = {
      ...evidence,
      issues: [
        ...evidence.issues,
        {
          rule: "emoji",
          message: "Emoji are not allowed in the title.",
          offendingText: "🔥",
        },
      ],
    };

    expect(factValues(evidence)).toEqual({
      Field: "Title",
      Characters: "34 of 30",
      Problems: "1",
    });
    expect(lists(withEmoji)["Problems to fix"]).toEqual([
      "Exceeds the 30 character limit (34).",
      "Emoji are not allowed in the title. 🔥",
    ]);
    expect(evidenceSections(evidence).summary).toBe(
      "Title has 1 text problem at 34 of 30 characters.",
    );
  });

  it("omits an empty list and keeps the summary sentence", () => {
    const evidence = evidenceOf("act-snoozed");
    const sections = evidenceSections(evidence);

    expect(sections.lists).toEqual([]);
    expect(sections.summary).toMatch(/new apps entered the top 10/);
  });
});
