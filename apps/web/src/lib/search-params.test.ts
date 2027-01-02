import {
  ACTION_CATEGORIES,
  ACTION_PRIORITIES,
  ACTION_RULES,
  ACTION_STATUSES,
  CHANGE_OWNERS,
  DISCOVERY_STATES,
  KEYWORD_BUCKETS,
  KEYWORD_SORTS,
  KEYWORD_SOURCES,
  KEYWORD_SUGGESTION_STRATEGIES,
  APP_STORE_LOCALIZATION_IDS,
  PORTFOLIO_HISTORY_DAYS,
} from "@asobeast/shared";
import { createSerializer } from "nuqs/server";
import { describe, expect, it } from "vitest";
import {
  COMBINATION_STATUSES,
  COMBINATION_WORD_COUNTS,
} from "./keyword-combinations";
import {
  CHANGE_WINDOWS,
  DISCOVERY_WINDOWS,
  MOVER_WINDOWS,
  RANGE_PRESETS,
  RATINGS_RANGES,
  VISIBILITY_RANGES,
} from "./ranges";
import { DEFAULT_MCP_CLIENT, MCP_CLIENTS } from "./mcp-snippets";
import { GRADES } from "./grade";
import { KEYWORD_MOVE_FILTERS } from "./keyword-day-change";
import { KEYWORD_ZONES } from "./keyword-zones";
import { POSITION_BANDS } from "./table/facets";
import { TREND_WINDOWS } from "./trend-window";
import { GAP_TABS } from "./gap-lists";
import {
  COMPARE_LISTS,
  compareListParser,
  RANKINGS_VIEWS,
  rankingsCompareParsers,
  rankingsViewParser,
  GAP_SORTS,
  GAP_URL_KEYS,
  gapSortParser,
  gapTableParsers,
  gapTabParser,
  VISIBILITY_VIEWS,
  visibilityViewParser,
  TOP10_VIEWS,
  top10ViewParser,
  alertFeedParsers,
  planParam,
  chartParsers,
  chartTableParsers,
  COMBINATION_URL_KEYS,
  COMBINATION_WORD_FILTERS,
  combinationParsers,
  combinationStatusParser,
  combinationWordsParser,
  keywordFilterParsers,
  keywordMoveParser,
  keywordZoneParser,
  keywordViewParser,
  KEYWORD_VIEWS,
  draftLocaleParser,
  ACTION_GROUPS,
  ACTION_SORTS,
  actionQueueParsers,
  actionPriorityParser,
  actionRuleParser,
  actionStatusParser,
  APP_SORTS,
  APP_VIEWS,
  CHART_VIEWS,
  appSortParser,
  appViewParser,
  DASHBOARD_METRICS,
  dashboardMetricParser,
  dashboardRangeParser,
  chartViewParser,
  changeDaysParser,
  changeOwnerParser,
  CHANGE_TEXT_SHEET_KEY,
  changeTextParser,
  countryParser,
  inspectParsers,
  matrixFilterParsers,
  discoveryDaysParser,
  discoveryStateParser,
  KEYWORD_STATUSES,
  KEYWORDS_TABS,
  keywordsTabParser,
  COVERAGE_SORTS,
  coverageSortParser,
  DISCOVERY_SORTS,
  discoverySortParser,
  gradeFacetParser,
  matrixSortParser,
  positionBandParser,
  VERSUS_FILTERS,
  versusParser,
  keywordBucketParser,
  keywordChartSelectionParser,
  keywordIdsParser,
  keywordSourceParser,
  keywordStatusParser,
  trendWindowParser,
  keywordSortParser,
  keywordTagsParser,
  marketParser,
  mcpClientParser,
  moverDaysParser,
  onlyGapsParser,
  rangeParser,
  ratingsRangeParser,
  reviewScoreParser,
  searchParser,
  serpDateParser,
  serpParser,
  breakdownParser,
  SORT_DIRECTIONS,
  sortDirectionParser,
  spiderTermParser,
  ideasSeedParser,
  suggestionStrategyParser,
  visibilityRangeParser,
  fieldAddParser,
  fieldLeftOutParser,
  fieldLocaleParser,
} from "./search-params";

interface LiteralParser {
  defaultValue: string;
  parse(value: string): string | null;
  serialize(value: string): string;
  parseServerSide(value: string | string[] | undefined): string;
}

type LiteralParserCase = readonly [
  string,
  LiteralParser,
  readonly string[],
  string,
];

const LITERAL_PARSERS: readonly LiteralParserCase[] = [
  ["range", rangeParser, RANGE_PRESETS, "30d"],
  ["visibilityRange", visibilityRangeParser, VISIBILITY_RANGES, "30d"],
  ["ratingsRange", ratingsRangeParser, RATINGS_RANGES, "30d"],
  [
    "suggestionStrategy",
    suggestionStrategyParser,
    KEYWORD_SUGGESTION_STRATEGIES,
    "metadata",
  ],
  ["mcpClient", mcpClientParser, MCP_CLIENTS, DEFAULT_MCP_CLIENT],
  ["keywordStatus", keywordStatusParser, KEYWORD_STATUSES, "all"],
  ["versus", versusParser, VERSUS_FILTERS, "all"],
  ["discoverySort", discoverySortParser, DISCOVERY_SORTS, "appearances"],
  ["changeOwner", changeOwnerParser, CHANGE_OWNERS, "all"],
  ["appSort", appSortParser, APP_SORTS, "visibility"],
  ["appView", appViewParser, APP_VIEWS, "table"],
  ["dashboardMetric", dashboardMetricParser, DASHBOARD_METRICS, "visibility"],
  ["chartView", chartViewParser, CHART_VIEWS, "columns"],
  ["keywordView", keywordViewParser, KEYWORD_VIEWS, "table"],
  ["keywordsTab", keywordsTabParser, KEYWORDS_TABS, "tracked"],
  ["discoveryState", discoveryStateParser, DISCOVERY_STATES, "all"],
  ["trendWindow", trendWindowParser, TREND_WINDOWS, "7d"],
] as const;

const NUMERIC_PARSERS = [
  ["discoveryDays", discoveryDaysParser, DISCOVERY_WINDOWS, 30],
  ["changeDays", changeDaysParser, CHANGE_WINDOWS, 90],
  ["moverDays", moverDaysParser, MOVER_WINDOWS, 7],
  ["dashboardRange", dashboardRangeParser, PORTFOLIO_HISTORY_DAYS, 30],
] as const;

const LIST_PARSERS = [
  ["actionStatus", actionStatusParser, ACTION_STATUSES, ["OPEN", "SNOOZED"]],
  ["actionPriority", actionPriorityParser, ACTION_PRIORITIES, []],
  ["actionRule", actionRuleParser, ACTION_RULES, []],
  ["keywordSource", keywordSourceParser, KEYWORD_SOURCES, []],
  ["keywordBucket", keywordBucketParser, KEYWORD_BUCKETS, []],
  ["gradeFacet", gradeFacetParser, GRADES, []],
  ["positionBand", positionBandParser, POSITION_BANDS, []],
  ["combinationWords", combinationWordsParser, COMBINATION_WORD_FILTERS, []],
  ["combinationStatus", combinationStatusParser, COMBINATION_STATUSES, []],
] as const;

const STRING_PARSERS = [
  ["market", marketParser],
  ["serp", serpParser],
  ["breakdown", breakdownParser],
  ["spiderTerm", spiderTermParser],
  ["ideasSeed", ideasSeedParser],
  ["search", searchParser],
] as const;

describe.each(LITERAL_PARSERS)(
  "%s parser",
  (_name, parser, members, expectedDefault) => {
    it("defaults to the documented value", () => {
      expect(parser.defaultValue).toBe(expectedDefault);
    });

    it.each(members)("round-trips the union member %s", (member) => {
      expect(parser.parse(parser.serialize(member))).toBe(member);
    });

    it.each(members)("accepts the union member %s from the url", (member) => {
      expect(parser.parseServerSide(member)).toBe(member);
    });

    it("falls back to the default for an unknown value", () => {
      expect(parser.parseServerSide("not-a-member")).toBe(expectedDefault);
    });

    it("returns null rather than throwing for an unknown value", () => {
      expect(parser.parse("not-a-member")).toBeNull();
    });

    it("falls back to the default for a missing value", () => {
      expect(parser.parseServerSide(undefined)).toBe(expectedDefault);
    });
  },
);

describe.each(NUMERIC_PARSERS)(
  "%s parser",
  (_name, parser, windows, expectedDefault) => {
    it("defaults to the documented window", () => {
      expect(parser.defaultValue).toBe(expectedDefault);
    });

    it.each(windows)("accepts the window %s", (window) => {
      expect(parser.parseServerSide(String(window))).toBe(window);
    });

    it.each(["0", "45", "not-a-number", ""])(
      "falls back to the default for %s",
      (value) => {
        expect(parser.parseServerSide(value)).toBe(expectedDefault);
      },
    );
  },
);

describe.each(LIST_PARSERS)(
  "%s parser",
  (_name, parser, members, expectedDefault) => {
    it("defaults to the documented selection", () => {
      expect(parser.defaultValue).toEqual(expectedDefault);
    });

    it("accepts every union member at once", () => {
      expect(parser.parseServerSide(members.join(","))).toEqual([...members]);
    });

    it("reads a repeated member once", () => {
      expect(
        parser.parseServerSide(`${members[0]},${members[0]},${members[0]}`),
      ).toEqual([members[0]]);
    });

    it("drops an unknown member rather than the whole selection", () => {
      expect(parser.parseServerSide(`${members[0]},not-a-member`)).toEqual([
        members[0],
      ]);
    });

    it("falls back to the default for a missing value", () => {
      expect(parser.parseServerSide(undefined)).toEqual(expectedDefault);
    });
  },
);

describe.each(STRING_PARSERS)("%s parser", (_name, parser) => {
  it("defaults to an empty selection", () => {
    expect(parser.defaultValue).toBe("");
  });

  it("keeps a value verbatim", () => {
    expect(parser.parseServerSide("fitness tracker")).toBe("fitness tracker");
  });

  it("falls back to the default for a missing value", () => {
    expect(parser.parseServerSide(undefined)).toBe("");
  });
});

describe("country parser", () => {
  it("defaults to every market", () => {
    expect(countryParser.defaultValue).toBe("");
    expect(countryParser.parseServerSide(undefined)).toBe("");
  });

  it.each([
    ["de", "de"],
    ["DE", "de"],
    ["Pl", "pl"],
  ])("reads %s as the storefront %s", (value, country) => {
    expect(countryParser.parseServerSide(value)).toBe(country);
  });

  it.each(["ZZZ", "d", "d3", "", "de "])(
    "falls back to every market for %j",
    (value) => {
      expect(countryParser.parseServerSide(value)).toBe("");
    },
  );
});

describe("matrix filter parsers", () => {
  it("the matrix filters carry the market", () => {
    expect(matrixFilterParsers.country).toBe(countryParser);
    expect(matrixFilterParsers.country.parseServerSide("DE")).toBe("de");
    expect(matrixFilterParsers.country.parseServerSide("ZZZ")).toBe("");
  });
});

describe("keywordIds parser", () => {
  it("defaults to an empty list", () => {
    expect(keywordIdsParser.defaultValue).toEqual([]);
  });

  it("reads a repeated id once", () => {
    expect(keywordIdsParser.parseServerSide("kw-2,kw-1,kw-2")).toEqual([
      "kw-2",
      "kw-1",
    ]);
  });

  it("keeps the order of the selected ids", () => {
    expect(keywordIdsParser.parseServerSide("kw-2,kw-1")).toEqual([
      "kw-2",
      "kw-1",
    ]);
  });
});

describe("onlyGaps parser", () => {
  it("defaults to showing everything", () => {
    expect(onlyGapsParser.defaultValue).toBe(false);
  });

  it.each([
    ["true", true],
    ["false", false],
  ])("parses %s", (value, expected) => {
    expect(onlyGapsParser.parseServerSide(value)).toBe(expected);
  });

  it("falls back to the default for a non-boolean value", () => {
    expect(onlyGapsParser.parseServerSide("yes")).toBe(false);
  });
});

describe("reviewScore parser", () => {
  it.each([1, 2, 3, 4, 5])("accepts the star rating %s", (score) => {
    expect(reviewScoreParser.parseServerSide(String(score))).toBe(score);
  });

  it.each(["0", "6", "3.5", "not-a-number"])(
    "rejects the out of range value %s",
    (value) => {
      expect(reviewScoreParser.parseServerSide(value)).toBeNull();
    },
  );
});

describe("action queue parsers", () => {
  const serialize = createSerializer(actionQueueParsers);

  it("leaves the default view out of the url", () => {
    expect(
      serialize({
        status: ["OPEN", "SNOOZED"],
        priority: [],
        rule: [],
        category: [],
        app: [],
        market: [],
        store: null,
        q: "",
        group: "priority",
        sort: "impact",
      }),
    ).toBe("");
  });

  it("falls back to the default group and sort for an unknown value", () => {
    expect(actionQueueParsers.group.parseServerSide("owner")).toBe("priority");
    expect(actionQueueParsers.sort.parseServerSide("random")).toBe("impact");
    expect(ACTION_GROUPS).toContain(
      actionQueueParsers.group.parseServerSide("app"),
    );
    expect(ACTION_SORTS).toContain(
      actionQueueParsers.sort.parseServerSide("newest"),
    );
  });

  it("reads several categories and drops unknown ones", () => {
    expect(
      actionQueueParsers.category.parseServerSide("metadata,markets"),
    ).toEqual(["metadata", "markets"]);
    expect(
      actionQueueParsers.category.parseServerSide("metadata,not-a-category"),
    ).toEqual(["metadata"]);
    expect(ACTION_CATEGORIES.length).toBeGreaterThan(0);
  });

  it("keeps market codes and app ids as given", () => {
    expect(actionQueueParsers.market.parseServerSide("us,de")).toEqual([
      "us",
      "de",
    ]);
    expect(actionQueueParsers.app.parseServerSide("app-1")).toEqual(["app-1"]);
  });

  it("reads a repeated market, app or category once", () => {
    expect(actionQueueParsers.market.parseServerSide("us,de,us")).toEqual([
      "us",
      "de",
    ]);
    expect(actionQueueParsers.app.parseServerSide("app-1,app-1")).toEqual([
      "app-1",
    ]);
    expect(
      actionQueueParsers.category.parseServerSide("metadata,metadata"),
    ).toEqual(["metadata"]);
  });
});

describe("chart parsers", () => {
  const serialize = createSerializer(chartParsers);

  it("leaves the default chart out of the url", () => {
    expect(
      serialize({
        view: "columns",
        store: "APP_STORE",
        country: "",
        collection: "free",
        genre: "overall",
        device: null,
        date: null,
        compare: "1d",
      }),
    ).toBe("");
  });

  it("keeps only a day on the calendar", () => {
    expect(chartParsers.date.parseServerSide("2026-10-13")).toBe("2026-10-13");
    expect(chartParsers.date.parseServerSide("2026-02-30")).toBeNull();
    expect(chartParsers.date.parseServerSide("13-10-2026")).toBeNull();
  });

  it("falls back for an unknown store, chart, device or window", () => {
    expect(chartParsers.store.parseServerSide("AMAZON")).toBe("APP_STORE");
    expect(chartParsers.collection.parseServerSide("top")).toBe("free");
    expect(chartParsers.device.parseServerSide("ipad")).toBeNull();
    expect(chartParsers.compare.parseServerSide("2d")).toBe("1d");
  });

  it("sorts the chart by position unless told otherwise", () => {
    expect(chartTableParsers.sort.parseServerSide(undefined)).toBe("position");
    expect(chartTableParsers.sort.parseServerSide("rating")).toBe("position");
    expect(chartTableParsers.sort.parseServerSide("app")).toBe("app");
    expect(chartTableParsers.sort.parseServerSide("genre")).toBe("genre");
  });
});

describe("sortDirection parser", () => {
  it.each(SORT_DIRECTIONS)("round-trips %s", (direction) => {
    expect(
      sortDirectionParser.parse(sortDirectionParser.serialize(direction)),
    ).toBe(direction);
  });

  it("rejects an unknown direction rather than defaulting to one", () => {
    expect(sortDirectionParser.parseServerSide("up")).toBeNull();
  });
});

describe("keywordSort parser", () => {
  it.each([
    "keyword",
    "source",
    "delta7d",
    "acquisitions",
    "reveal",
    ...KEYWORD_SORTS,
  ])("accepts the table sort %s", (sort) => {
    expect(keywordSortParser.parseServerSide(sort)).toBe(sort);
  });

  it("answers null when the url names no sort", () => {
    expect(keywordSortParser.parseServerSide(undefined)).toBeNull();
  });

  it("answers null for an unknown sort rather than a default", () => {
    expect(keywordSortParser.parseServerSide("not-a-member")).toBeNull();
    expect(keywordSortParser.parse("not-a-member")).toBeNull();
  });
});

describe("search parser", () => {
  it("keeps surrounding spaces rather than trimming the search", () => {
    expect(searchParser.parseServerSide(" pomo ")).toBe(" pomo ");
  });
});

describe("matrixSort parser", () => {
  it("keeps a competitor column id", () => {
    expect(matrixSortParser.parseServerSide("c:comp-1")).toBe("c:comp-1");
  });

  it("keeps the api order when nothing is named", () => {
    expect(matrixSortParser.parseServerSide(undefined)).toBeNull();
  });
});

describe("coverageSort parser", () => {
  it.each(COVERAGE_SORTS)("accepts the column %s", (sort) => {
    expect(coverageSortParser.parseServerSide(sort)).toBe(sort);
  });

  it("keeps the api order when nothing or something unknown is named", () => {
    expect(coverageSortParser.parseServerSide(undefined)).toBeNull();
    expect(coverageSortParser.parseServerSide("title")).toBeNull();
  });
});

describe("combination parsers", () => {
  it("offer one word count filter per combination size", () => {
    expect([...COMBINATION_WORD_FILTERS]).toEqual(
      COMBINATION_WORD_COUNTS.map(String),
    );
  });

  it("use address keys no other keyword monitor control uses", () => {
    const taken = new Set([
      ...Object.keys(keywordFilterParsers),
      "view",
      "country",
      "sort",
      "dir",
      "serp",
      "strategy",
      "spider",
    ]);
    const keys = Object.values(COMBINATION_URL_KEYS);
    expect(new Set(keys).size).toBe(Object.keys(combinationParsers).length);
    expect(keys.filter((key) => taken.has(key))).toEqual([]);
  });
});

describe("keyword tags parser", () => {
  it("reads a comma list of tags and defaults to none", () => {
    expect(keywordTagsParser.parseServerSide("core,brand")).toEqual([
      "core",
      "brand",
    ]);
    expect(keywordTagsParser.parseServerSide(undefined)).toEqual([]);
  });

  it("reads a repeated tag once", () => {
    expect(keywordTagsParser.parseServerSide("core,brand,core")).toEqual([
      "core",
      "brand",
    ]);
  });
});

describe("draftLocale parser", () => {
  it.each(APP_STORE_LOCALIZATION_IDS)("accepts the localization %s", (id) => {
    expect(draftLocaleParser.parseServerSide(id)).toBe(id);
  });

  it("drafts the primary listing for a missing, miscased or unknown value", () => {
    expect(draftLocaleParser.parseServerSide(undefined)).toBeNull();
    expect(draftLocaleParser.parseServerSide("es-mx")).toBeNull();
    expect(draftLocaleParser.parseServerSide("xx")).toBeNull();
  });
});

describe("changeOwner parser", () => {
  const serialize = createSerializer({ changes: changeOwnerParser });

  it("keeps the default out of the url", () => {
    expect(serialize({ changes: "all" })).toBe("");
  });

  it("writes a narrowed owner into the url", () => {
    expect(serialize({ changes: "competitors" })).toBe("?changes=competitors");
  });
});

describe("changeText parser", () => {
  const serialize = createSerializer({
    [CHANGE_TEXT_SHEET_KEY]: changeTextParser,
  });

  it("defaults to an empty id when absent, empty or whitespace", () => {
    expect(CHANGE_TEXT_SHEET_KEY).toBe("changeText");
    expect(changeTextParser.defaultValue).toBe("");
    expect(changeTextParser.parseServerSide(undefined)).toBe("");
    expect(changeTextParser.parseServerSide("")).toBe("");
    expect(changeTextParser.parseServerSide("   ")).toBe("");
  });

  it("round trips an event id and leaves the default out of the url", () => {
    expect(changeTextParser.parse("chg-text-1")).toBe("chg-text-1");
    expect(changeTextParser.parseServerSide("chg-text-1")).toBe("chg-text-1");
    expect(serialize({ changeText: "chg-text-1" })).toBe(
      "?changeText=chg-text-1",
    );
    expect(serialize({ changeText: "" })).toBe("");
  });
});

describe("planParam", () => {
  it("reads either paid plan and nothing else", () => {
    expect(planParam.parse("indie")).toBe("indie");
    expect(planParam.parse("ultimate")).toBe("ultimate");
    expect(planParam.parse("trial")).toBeNull();
    expect(planParam.parse("free")).toBeNull();
  });
});

describe("serpDate parser", () => {
  it("accepts a calendar day", () => {
    expect(serpDateParser.parse("2026-10-30")).toBe("2026-10-30");
  });

  it.each(["2026-02-30", "yesterday"])("refuses %s", (value) => {
    expect(serpDateParser.parse(value)).toBeNull();
  });
});

describe("keywordMoveParser", () => {
  it.each(KEYWORD_MOVE_FILTERS)("round trips %s", (filter) => {
    expect(keywordMoveParser.parse(keywordMoveParser.serialize(filter))).toBe(
      filter,
    );
  });

  it("reads an unknown choice as every keyword", () => {
    expect(keywordMoveParser.parse("rose")).toBeNull();
  });
});

describe("keywordZone parser", () => {
  it.each(KEYWORD_ZONES)("round trips %s", (zone) => {
    expect(keywordZoneParser.parse(keywordZoneParser.serialize(zone))).toBe(
      zone,
    );
  });

  it.each(["sideways", "", "quickwins"])("ignores %j", (value) => {
    expect(keywordZoneParser.parseServerSide(value)).toBeNull();
  });

  it("has no default and is a keyword filter", () => {
    expect(Reflect.get(keywordZoneParser, "defaultValue")).toBeUndefined();
    expect(Object.keys(keywordFilterParsers)).toContain("zone");
  });
});

describe("keyword type parser", () => {
  const serialize = createSerializer({ type: keywordFilterParsers.type });

  it("reads a comma list of classes and defaults to none", () => {
    expect(
      keywordFilterParsers.type.parseServerSide("ownBrand,generic"),
    ).toEqual(["ownBrand", "generic"]);
    expect(keywordFilterParsers.type.parseServerSide(undefined)).toEqual([]);
  });

  it("round trips the selected classes and keeps none out of the url", () => {
    expect(serialize({ type: ["ownBrand", "competitorBrand"] })).toBe(
      "?type=ownBrand,competitorBrand",
    );
    expect(serialize({ type: [] })).toBe("");
  });

  it("reads a repeated class once", () => {
    expect(
      keywordFilterParsers.type.parseServerSide("generic,ownBrand,generic"),
    ).toEqual(["generic", "ownBrand"]);
  });

  it("drops a class it does not know", () => {
    expect(keywordFilterParsers.type.parseServerSide("brand,generic")).toEqual([
      "generic",
    ]);
  });
});

describe("alert feed parsers", () => {
  it("keeps only the feed events of a type list", () => {
    expect(
      alertFeedParsers.type.parse("rank.dropped,nope,chart.entered"),
    ).toEqual(["rank.dropped", "chart.entered"]);
  });

  it("reads a repeated type once", () => {
    expect(
      alertFeedParsers.type.parse("rank.dropped,chart.entered,rank.dropped"),
    ).toEqual(["rank.dropped", "chart.entered"]);
  });

  it("defaults to every type, no app and no search", () => {
    expect(alertFeedParsers.type.parseServerSide(undefined)).toEqual([]);
    expect(alertFeedParsers.app.parseServerSide(undefined)).toBeNull();
    expect(alertFeedParsers.q.parseServerSide(undefined)).toBe("");
  });
});

describe("keywordChartSelectionParser", () => {
  const serialize = createSerializer({ keywords: keywordChartSelectionParser });

  it("defaults to the hidden mode when the param is missing", () => {
    expect(keywordChartSelectionParser.parseServerSide(undefined)).toEqual({
      mode: "hidden",
    });
    expect(serialize({ keywords: { mode: "hidden" } })).toBe("");
  });

  it("reads an empty value as hidden and leaves the default out of the address", () => {
    expect(keywordChartSelectionParser.parseServerSide("")).toEqual({
      mode: "hidden",
    });
    expect(serialize({ keywords: { mode: "hidden" } })).toBe("");
  });

  it("reads a comma list as the charted ids and writes them back", () => {
    expect(keywordChartSelectionParser.parseServerSide("kw-1,kw-2")).toEqual({
      mode: "chart",
      ids: ["kw-1", "kw-2"],
    });
    expect(
      serialize({ keywords: { mode: "chart", ids: ["kw-1", "kw-2"] } }),
    ).toBe("?keywords=kw-1,kw-2");
  });

  it("reads a bare comma list and empty segments as hidden", () => {
    expect(keywordChartSelectionParser.parseServerSide(",")).toEqual({
      mode: "hidden",
    });
  });

  it("compares selections by mode and ids", () => {
    const parser = keywordChartSelectionParser;
    expect(
      parser.eq(
        { mode: "chart", ids: ["kw-1", "kw-2"] },
        { mode: "chart", ids: ["kw-1", "kw-2"] },
      ),
    ).toBe(true);
    expect(
      parser.eq(
        { mode: "chart", ids: ["kw-1"] },
        { mode: "chart", ids: ["kw-2"] },
      ),
    ).toBe(false);
    expect(parser.eq({ mode: "chart", ids: [] }, { mode: "hidden" })).toBe(
      false,
    );
    expect(parser.eq({ mode: "hidden" }, { mode: "hidden" })).toBe(true);
  });
});

describe("the gap analysis url state", () => {
  it("defaults the tab to the keyword gaps and reads the four tabs", () => {
    expect(gapTabParser.defaultValue).toBe("gaps");
    expect(GAP_TABS.map((tab) => gapTabParser.parse(tab))).toEqual([
      "gaps",
      "winnable",
      "threats",
      "lead",
    ]);
    expect(gapTabParser.parse("other")).toBeNull();
  });

  it("defaults the sort to opportunity and reads its own columns", () => {
    expect(gapSortParser.defaultValue).toBe("opportunity");
    expect(GAP_SORTS.every((sort) => gapSortParser.parse(sort) === sort)).toBe(
      true,
    );
    expect(gapSortParser.parse("volume")).toBeNull();
  });

  it("keeps its own keys apart from the matrix", () => {
    expect(Object.values(GAP_URL_KEYS)).toEqual([
      "gapSort",
      "gapDir",
      "gapQ",
      "gapCountry",
    ]);
    expect(Object.values(GAP_URL_KEYS)).not.toEqual(
      expect.arrayContaining(["sort", "dir", "q", "country"]),
    );
  });

  it("writes a tab other than the first and nothing for the first", () => {
    const serialize = createSerializer({ gaps: gapTabParser });

    expect(serialize({ gaps: "winnable" })).toBe("?gaps=winnable");
    expect(serialize({ gaps: "gaps" })).toBe("");
  });

  it("writes the share of voice view and nothing for visibility", () => {
    const serialize = createSerializer({ visView: visibilityViewParser });

    expect(visibilityViewParser.defaultValue).toBe("visibility");
    expect(VISIBILITY_VIEWS).toEqual([
      "visibility",
      "share",
      "top10",
      "rating",
    ]);
    expect(serialize({ visView: "share" })).toBe("?visView=share");
    expect(serialize({ visView: "visibility" })).toBe("");
  });

  it("reads the peers view of the top 10 chart and writes nothing for bands", () => {
    const serialize = createSerializer({ top10: top10ViewParser });

    expect(TOP10_VIEWS).toEqual(["bands", "peers"]);
    expect(top10ViewParser.parseServerSide("peers")).toBe("peers");
    expect(top10ViewParser.parseServerSide("median")).toBe("bands");
    expect(top10ViewParser.parseServerSide(undefined)).toBe("bands");
    expect(serialize({ top10: "peers" })).toBe("?top10=peers");
    expect(serialize({ top10: "bands" })).toBe("");
  });

  it("renames the table keys when serialized", () => {
    const serialize = createSerializer(gapTableParsers, {
      urlKeys: GAP_URL_KEYS,
    });

    expect(
      serialize({ sort: "popularity", dir: "asc", q: "focus", country: "de" }),
    ).toBe("?gapSort=popularity&gapDir=asc&gapQ=focus&gapCountry=de");
  });
});

describe("inspection id parser", () => {
  it("reads an inspection id", () => {
    expect(inspectParsers.id.parseServerSide("insp_1")).toBe("insp_1");
  });

  it.each(["", "  "])("treats %j as no selection", (value) => {
    expect(inspectParsers.id.parseServerSide(value)).toBeNull();
  });
});

describe("fieldAddParser", () => {
  const serialize = createSerializer({
    fieldLocale: fieldLocaleParser,
    fieldAdd: fieldAddParser,
  });

  it("round trips the phrases in order", () => {
    const query = serialize({
      fieldLocale: "en-US",
      fieldAdd: ["focus timer", "deep work"],
    });
    const params = new URLSearchParams(query);
    expect(fieldAddParser.parse(params.get("fieldAdd") ?? "")).toEqual([
      "focus timer",
      "deep work",
    ]);
  });

  it("keeps a phrase holding the separator whole", () => {
    const query = serialize({ fieldAdd: ["focus timer", "a,b"] });
    const params = new URLSearchParams(query);
    expect(fieldAddParser.parse(params.get("fieldAdd") ?? "")).toEqual([
      "focus timer",
      "a,b",
    ]);
  });

  it("leaves the parameter out when nothing is added", () => {
    expect(serialize({ fieldLocale: "en-US", fieldAdd: null })).toBe(
      "?fieldLocale=en-US",
    );
  });
});

describe("fieldLeftOutParser", () => {
  it("reads a positive whole count", () => {
    expect(fieldLeftOutParser.parse("2")).toBe(2);
    expect(fieldLeftOutParser.serialize(2)).toBe("2");
  });

  it("ignores a count that is not a positive whole number", () => {
    for (const value of ["0", "-1", "1.5", "two", ""]) {
      expect(fieldLeftOutParser.parse(value)).toBeNull();
    }
  });
});

describe("rankings compare state", () => {
  it("adds compare as a third positions view", () => {
    expect(RANKINGS_VIEWS).toEqual(["chart", "days", "compare"]);
    expect(rankingsViewParser.parse("compare")).toBe("compare");
  });

  it("reads both compare days as utc dates", () => {
    expect(rankingsCompareParsers.compareFrom.parse("2026-11-01")).toBe(
      "2026-11-01",
    );
    expect(rankingsCompareParsers.compareTo.parse("2026-13-01")).toBeNull();
  });

  it("reads the compare list and leaves entered out of the url", () => {
    const serialize = createSerializer({ compareList: compareListParser });

    expect(COMPARE_LISTS).toEqual(["entered", "left", "ranked", "unranked"]);
    expect(compareListParser.parse("left")).toBe("left");
    expect(compareListParser.parse("other")).toBeNull();
    expect(serialize({ compareList: "unranked" })).toBe(
      "?compareList=unranked",
    );
    expect(serialize({ compareList: "entered" })).toBe("");
  });
});
