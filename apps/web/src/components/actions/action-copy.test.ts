import {
  ACTION_RULE_TITLES,
  ACTION_RULES,
  type ActionEvidence,
} from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { ACTIONS } from "../../../e2e/fixtures.mts";
import { ACTION_RULE_LABEL, summarizeEvidence } from "./action-copy";

const SEEN_AT = "2026-10-14T03:00:00.000Z";
const EIGHT_DAYS_EARLIER = "2026-10-06";

function evidenceOf(id: string): ActionEvidence {
  const evidence = ACTIONS.find((item) => item.id === id)?.evidence;
  if (!evidence) throw new Error(`no evidence for ${id}`);
  return evidence;
}

const lasting = (id: string, since: string): ActionEvidence =>
  Object.assign({}, evidenceOf(id), { since });

describe("summarizeEvidence", () => {
  it("rounds a stored score to one decimal", () => {
    const summary = summarizeEvidence({
      rule: "keyword.add_uncovered",
      opportunity: 60.24,
      traffic: null,
      volume: 45.43165338804846,
      difficulty: null,
      relevance: null,
      latestPosition: null,
      indexedFields: [],
      uncoveredFields: ["title"],
      keywordFieldCharsFree: null,
      scoreProvenance: null,
    });

    expect(summary).toBe(
      "Opportunity 60.2 with volume 45.4, and no indexed field contains it.",
    );
  });

  it("names a missing measure instead of printing null", () => {
    const summary = summarizeEvidence({
      rule: "keyword.add_uncovered",
      opportunity: 60,
      traffic: null,
      volume: null,
      difficulty: null,
      relevance: null,
      latestPosition: null,
      indexedFields: [],
      uncoveredFields: ["title"],
      keywordFieldCharsFree: null,
      scoreProvenance: null,
    });

    expect(summary).toContain("volume —");
  });
});

describe("summarizeEvidence for a drop that lasts", () => {
  it("says since when visibility has stayed down", () => {
    expect(
      summarizeEvidence(lasting("act-slide", EIGHT_DAYS_EARLIER), SEEN_AT),
    ).toBe(
      "Visibility in United States has stayed down since Oct 6, 2026: 40 before the drop, 32.5 now.",
    );
  });

  it("says since when Get taps have stayed down", () => {
    expect(
      summarizeEvidence(lasting("act-conversion", EIGHT_DAYS_EARLIER), SEEN_AT),
    ).toBe(
      "Get taps have stayed down since Oct 6, 2026: 61 a day before the drop, 44 a day over the last 7 days.",
    );
  });

  it("says since when the rating has stayed down", () => {
    expect(
      summarizeEvidence(lasting("act-decline", EIGHT_DAYS_EARLIER), SEEN_AT),
    ).toBe(
      "Your rating has stayed down since Oct 6, 2026: 4.5 before the drop, 3.5 over the last 14 days.",
    );
  });

  it("keeps the first detection's sentence when since is the capture day", () => {
    expect(summarizeEvidence(lasting("act-slide", "2026-10-14"), SEEN_AT)).toBe(
      "US visibility fell from 40 to 32.5 and 1 keyword fell, with no change of yours to explain it.",
    );
    expect(
      summarizeEvidence(lasting("act-conversion", "2026-10-14"), SEEN_AT),
    ).toBe(
      "Get taps averaged 44 a day over the last 7 complete days against 61 before, while product page views held at 402 against 410.",
    );
    expect(
      summarizeEvidence(lasting("act-decline", "2026-10-14"), SEEN_AT),
    ).toBe(
      "Reviews from the last 14 days average 3.5 against 4.5 before, with no single complaint theme behind it.",
    );
  });

  it("keeps today's sentence without since", () => {
    expect(summarizeEvidence(evidenceOf("act-slide"), SEEN_AT)).toBe(
      "US visibility fell from 40 to 32.5 and 1 keyword fell, with no change of yours to explain it.",
    );
    expect(summarizeEvidence(evidenceOf("act-conversion"), SEEN_AT)).toBe(
      "Get taps averaged 44 a day over the last 7 complete days against 61 before, while product page views held at 402 against 410.",
    );
    expect(summarizeEvidence(evidenceOf("act-decline"), SEEN_AT)).toBe(
      "Reviews from the last 14 days average 3.5 against 4.5 before, with no single complaint theme behind it.",
    );
  });

  it("keeps today's sentence when the capture time is unknown", () => {
    expect(summarizeEvidence(lasting("act-slide", EIGHT_DAYS_EARLIER))).toBe(
      "US visibility fell from 40 to 32.5 and 1 keyword fell, with no change of yours to explain it.",
    );
  });
});

describe("ACTION_RULE_LABEL", () => {
  it("names every rule", () => {
    expect(Object.keys(ACTION_RULE_LABEL).sort()).toEqual(
      [...ACTION_RULES].sort(),
    );
  });

  it("reads as prose rather than as a rule identifier", () => {
    for (const rule of ACTION_RULES) {
      expect(ACTION_RULE_LABEL[rule]).not.toMatch(/[._]/);
      expect(ACTION_RULE_LABEL[rule]).not.toBe(ACTION_RULE_TITLES[rule]);
    }
  });
});
