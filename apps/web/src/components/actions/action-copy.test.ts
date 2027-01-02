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
  it("says since when a visibility drop has been reported", () => {
    expect(
      summarizeEvidence(lasting("act-slide", EIGHT_DAYS_EARLIER), SEEN_AT),
    ).toBe(
      "Visibility in United States is still down, reported since Oct 6, 2026: 40 before the drop, 32.5 now.",
    );
  });

  it("says since when a fall of Get taps has been reported", () => {
    expect(
      summarizeEvidence(lasting("act-conversion", EIGHT_DAYS_EARLIER), SEEN_AT),
    ).toBe(
      "Get taps are still down, reported since Oct 6, 2026: 61 a day before the drop, 44 a day over the last 7 days.",
    );
  });

  it("says since when a rating decline has been reported", () => {
    expect(
      summarizeEvidence(lasting("act-decline", EIGHT_DAYS_EARLIER), SEEN_AT),
    ).toBe(
      "Your rating is still down, reported since Oct 6, 2026: 4.5 before the drop, 3.5 over the last 14 days.",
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
      "Reviews from the last 14 days average 3.5 against 4.5 before, since version 4.2.0, released Jul 20, 2026. The rating fell in 2 App Store markets over the same days.",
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
      "Reviews from the last 14 days average 3.5 against 4.5 before, since version 4.2.0, released Jul 20, 2026. The rating fell in 2 App Store markets over the same days.",
    );
  });

  it("keeps today's sentence when the capture time is unknown", () => {
    expect(summarizeEvidence(lasting("act-slide", EIGHT_DAYS_EARLIER))).toBe(
      "US visibility fell from 40 to 32.5 and 1 keyword fell, with no change of yours to explain it.",
    );
  });
});

const withEvidence = (id: string, extra: object): ActionEvidence =>
  Object.assign({}, evidenceOf(id), extra);

const DROPPED = { keywordId: "kw-1", text: "habit tracker", from: 4, to: 19 };

describe("summarizeEvidence for a drop after your change", () => {
  it("names the changed fields by their labels", () => {
    expect(
      summarizeEvidence(
        withEvidence("act-drop", { fields: ["summary", "title"] }),
      ),
    ).toBe(
      "You changed your short description and title on Jul 24, 2026 and 1 tracked keyword fell.",
    );
  });

  it("leaves the fallen keywords out when none fell", () => {
    expect(
      summarizeEvidence(withEvidence("act-drop", { droppedKeywords: [] })),
    ).toBe(
      "You changed your title on Jul 24, 2026, and visibility fell from 42.1 to 31.4.",
    );
  });

  it("says one keyword fell", () => {
    expect(summarizeEvidence(evidenceOf("act-drop"))).toBe(
      "You changed your title on Jul 24, 2026 and 1 tracked keyword fell.",
    );
  });

  it("says three keywords fell", () => {
    expect(
      summarizeEvidence(
        withEvidence("act-drop", {
          droppedKeywords: [DROPPED, DROPPED, DROPPED],
        }),
      ),
    ).toBe(
      "You changed your title on Jul 24, 2026 and 3 tracked keywords fell.",
    );
  });
});

describe("summarizeEvidence for a rating decline", () => {
  it("names the release behind a rating decline", () => {
    expect(
      summarizeEvidence(withEvidence("act-decline", { markets: undefined })),
    ).toBe(
      "Reviews from the last 14 days average 3.5 against 4.5 before, since version 4.2.0, released Jul 20, 2026.",
    );
  });

  it("names the markets that fell", () => {
    expect(
      summarizeEvidence(withEvidence("act-decline", { release: undefined })),
    ).toBe(
      "Reviews from the last 14 days average 3.5 against 4.5 before. The rating fell in 2 App Store markets over the same days.",
    );
  });

  it("says no theme stands out when the evidence names none", () => {
    expect(
      summarizeEvidence(
        withEvidence("act-decline", { release: undefined, markets: [] }),
      ),
    ).toBe(
      "Reviews from the last 14 days average 3.5 against 4.5 before, with no single complaint theme behind it.",
    );
  });
});

describe("summarizeEvidence for a conversion drop", () => {
  const RATES = {
    pageViewConversionBefore: 0.1488,
    pageViewConversionAfter: 0.1095,
  };

  it("reads a conversion drop as a rate", () => {
    expect(summarizeEvidence(withEvidence("act-conversion", RATES))).toBe(
      "Get taps per product page view fell from 14.9% to 10.9% over the last 7 days.",
    );
  });

  it("adds the traffic sentence when views rose", () => {
    expect(
      summarizeEvidence(
        withEvidence("act-conversion", { ...RATES, pageViewsAfter: 600 }),
      ),
    ).toBe(
      "Get taps per product page view fell from 14.9% to 10.9% over the last 7 days. Product page views rose from 410 to 600 a day in the same days.",
    );
  });

  it("leaves the traffic sentence out when views rose under a tenth", () => {
    expect(
      summarizeEvidence(
        withEvidence("act-conversion", { ...RATES, pageViewsAfter: 440 }),
      ),
    ).toBe(
      "Get taps per product page view fell from 14.9% to 10.9% over the last 7 days.",
    );
  });

  it("keeps the stored sentence for evidence without a rate", () => {
    expect(summarizeEvidence(evidenceOf("act-conversion"))).toBe(
      "Get taps averaged 44 a day over the last 7 complete days against 61 before, while product page views held at 402 against 410.",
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
