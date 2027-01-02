import { describe, expect, it } from "vitest";
import { ACTION_RULES, type ActionEvidence } from "@asobeast/shared";
import { ACTIONS } from "../../../e2e/fixtures.mts";
import { actionBrief, briefText } from "./action-brief";

const evidenceOf = (id: string): ActionEvidence => {
  const evidence = ACTIONS.find((action) => action.id === id)?.evidence;
  if (!evidence) throw new Error(`no evidence for ${id}`);
  return evidence;
};

const brief = (id: string): string =>
  briefText(actionBrief(evidenceOf(id)), "UTC", "12h");

describe("actionBrief", () => {
  it("says why an uncovered keyword is worth adding and where it fits", () => {
    expect(brief("act-uncovered")).toBe(
      "Opportunity 66.5 · volume 62 · in no indexed field · 18 characters free in the keyword field",
    );
  });

  it("names the positions and the apps that entered above a defended keyword", () => {
    expect(brief("act-defend")).toBe(
      "You moved from #4 to #6 · Rival Habits entered at #3, Streaks Pro entered at #5",
    );
    expect(brief("act-snoozed")).toBe(
      "You moved from #7 to #9 · no new app at or above you",
    );
  });

  it("ties a visibility drop to the listing change before it", () => {
    expect(brief("act-drop")).toBe(
      "Visibility fell from 42.1 to 31.4 · your title changed on Jul 24, 2026 · 1 keyword fell",
    );
    expect(brief("act-slide")).toBe(
      "Visibility fell from 40.0 to 32.5 · 14 days with no change of yours · 1 keyword fell",
    );
  });

  it("says since when a lasting drop has been reported", () => {
    const seenAt = "2026-10-14T03:00:00.000Z";
    const lasting = (id: string): string =>
      briefText(
        actionBrief(
          Object.assign({}, evidenceOf(id), { since: "2026-10-06" }),
          seenAt,
        ),
        "UTC",
        "12h",
      );

    expect(lasting("act-slide")).toBe(
      "Visibility fell from 40.0 to 32.5 · reported since Oct 6, 2026 with no change of yours · 1 keyword fell",
    );
    expect(lasting("act-conversion")).toContain("reported since Oct 6, 2026");
    expect(lasting("act-decline")).toContain("reported since Oct 6, 2026");
    expect(
      briefText(
        actionBrief(
          Object.assign({}, evidenceOf("act-slide"), { since: "2026-10-14" }),
          seenAt,
        ),
        "UTC",
        "12h",
      ),
    ).toBe(brief("act-slide"));
  });

  it("quotes a competitor's new text and the keywords it took", () => {
    expect(brief("act-overtake")).toBe(
      'New title "Tomato Focus: Habit Tracker" · ahead of you on habit tracker and streak counter',
    );
  });

  it("counts the characters of a field with a text problem", () => {
    expect(brief("act-lint")).toBe("Title is 34 of 30 characters");
  });

  it("reads the funnel figures of a conversion drop", () => {
    expect(brief("act-conversion")).toBe(
      "Get taps fell from 61 to 44 a day · page views 410 to 402 · conversion 3.1% to 2.2%",
    );
  });

  it("marks the figure a reader should see first", () => {
    const [first] = actionBrief(evidenceOf("act-prune"));

    expect(first).toEqual(["Never ranked in ", { strong: "40" }, " checks"]);
  });

  it("names how deep the checks looked", () => {
    const evidence = evidenceOf("act-prune");
    if (evidence.rule !== "keyword.prune") throw new Error(evidence.rule);
    const unchanged = ["Never ranked in ", { strong: "40" }, " checks"];

    expect(actionBrief({ ...evidence, checkedDepth: 30 })[0]).toEqual([
      "Never ranked in the top ",
      { strong: "30" },
      " results the store listed, over ",
      { strong: "40" },
      " checks",
    ]);
    expect(actionBrief({ ...evidence, checkedDepth: 200 })[0]).toEqual(
      unchanged,
    );
    expect(actionBrief({ ...evidence, checkedDepth: null })[0]).toEqual(
      unchanged,
    );
    expect(
      actionBrief({ ...evidence, rankedDays: 3, checkedDepth: 30 })[0],
    ).toEqual(["Ranked on ", { strong: "3 of 40" }, " checks"]);
  });

  it("says how long ago the competitors last updated, never how often", () => {
    const evidence = evidenceOf("act-stale");
    if (evidence.rule !== "listing.ship_update") throw new Error(evidence.rule);

    const brief = (competitorMedianDays: number) =>
      briefText(
        actionBrief({
          ...evidence,
          competitorMedianDays,
          competitorsCompared: 3,
        }),
        "UTC",
        "12h",
      );

    expect(brief(25)).toContain(
      "competitors last updated 25 days ago (median of 3)",
    );
    expect(brief(1)).toContain("competitors last updated 1 day ago");
  });

  it.each([
    ["America/Los_Angeles", "2026-07-11T03:00:00.000Z", "Jul 10, 2026"],
    ["Pacific/Kiritimati", "2026-07-10T11:00:00.000Z", "Jul 11, 2026"],
  ])("dates the last store update in %s", (zone, storeUpdatedAt, day) => {
    const evidence = evidenceOf("act-stale");
    if (evidence.rule !== "listing.ship_update") throw new Error(evidence.rule);

    expect(
      briefText(actionBrief({ ...evidence, storeUpdatedAt }), zone, "12h"),
    ).toMatch(new RegExp(`^Last update ${day} · `));
  });

  it.each([
    ["America/Los_Angeles", "2026-07-11T03:00:00.000Z", "Jul 10, 2026"],
    ["Pacific/Kiritimati", "2026-07-10T11:00:00.000Z", "Jul 11, 2026"],
  ])(
    "dates the oldest unanswered review in %s",
    (zone, oldestUnansweredAt, day) => {
      const evidence = evidenceOf("act-reply");
      if (evidence.rule !== "reviews.reply_negative") {
        throw new Error(evidence.rule);
      }

      expect(
        briefText(
          actionBrief({ ...evidence, oldestUnansweredAt }),
          zone,
          "12h",
        ),
      ).toMatch(new RegExp(`oldest from ${day}$`));
    },
  );

  it("has a reason for every rule the mock queue holds", () => {
    const rules = new Set<string>();
    for (const action of ACTIONS) {
      if (!action.evidence) continue;
      rules.add(action.rule);
      expect(briefText(actionBrief(action.evidence), "UTC", "12h")).not.toBe(
        "",
      );
    }

    expect(ACTION_RULES.filter((rule) => !rules.has(rule))).toEqual([]);
  });
});
