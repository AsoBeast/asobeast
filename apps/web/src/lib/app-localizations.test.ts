import { describe, expect, it } from "vitest";
import {
  keywordFieldChars,
  type AppLocalizationItem,
  type AppLocalizationOrigin,
  type AppLocalizationsResult,
  type AppStoreLocalization,
  type KeywordFieldMarketPreview,
  type KeywordFieldSavePreview,
  type LocalizationReader,
  type MarketLocalizationRead,
  type LocalizationReadRole,
  type MarketSuggestion,
  type MarketSuggestionsResult,
  type LocalizedKeywordFieldResult,
  type StoreImportState,
} from "@asobeast/shared";
import {
  addableGroups,
  addedSentence,
  droppedSentence,
  editLocalizationHref,
  LOCALIZATIONS_POLL_LIMIT,
  LOCALIZATIONS_POLL_MS,
  PENDING_READ_SLOW_POLL_MS,
  localizationsPollInterval,
  hasMarketReads,
  keywordFieldDraft,
  localizationMatrix,
  localizationsSectionHref,
  ownsKeywordFields,
  unlistedHome,
  suggestedHint,
  openLocalization,
  readingStorefrontNames,
  removeDescription,
  saveCostText,
  savedDescription,
  saveQuotaNotice,
  selectedCost,
  shouldConfirmSave,
  tracksNewPhrases,
  uniqueWordCount,
  unlistedReads,
  unshippedReads,
  upsertLocalization,
  withoutLocalization,
} from "./app-localizations";

const reader = (
  country: string,
  role: LocalizationReadRole,
  home = false,
): LocalizationReader => ({ country, role, home });

function item(
  localization: AppStoreLocalization,
  origin: AppLocalizationOrigin,
  readBy: LocalizationReader[],
  phrases: string[] = [],
): AppLocalizationItem {
  return {
    localization,
    origin,
    phrases,
    charactersUsed: keywordFieldChars(phrases),
    charactersLimit: 100,
    readBy,
    updatedAt: null,
  };
}

const market = (
  country: string,
  role: LocalizationReadRole,
  newPhrases: string[],
  home = false,
): KeywordFieldMarketPreview => ({
  country,
  role,
  home,
  newPhrases,
  keywordMarkets: newPhrases.length,
  dailyRequests: newPhrases.length,
});

const preview = (
  patch: Partial<KeywordFieldSavePreview>,
): KeywordFieldSavePreview => ({
  localization: "es-MX",
  phrases: [],
  added: [],
  dropped: [],
  duplicatesRemoved: 0,
  charactersUsed: 0,
  charactersLimit: 100,
  markets: [],
  quota: null,
  ...patch,
});

const US = market("us", "additional", [], true);
const MX = market("mx", "default", []);

const RESULT: AppLocalizationsResult = {
  home: "us",
  markets: ["us", "mx"],
  storeManaged: false,
  storeSync: null,
  storeImport: "unavailable",
  localizations: [
    item("en-US", "home", [reader("us", "default", true)]),
    item("es-MX", "manual", [
      reader("us", "additional", true),
      reader("mx", "default"),
    ]),
  ],
};

const saved = (
  phrases: string[],
  trackedIn: string[],
  duplicatesRemoved = 0,
): LocalizedKeywordFieldResult => ({
  localization: item("es-MX", "manual", [], phrases),
  duplicatesRemoved,
  trackedIn,
});

describe("localizationMatrix", () => {
  it("W-LOC-01 has no matrix for one market and one localization", () => {
    expect(
      localizationMatrix({
        home: "us",
        markets: ["us"],
        storeManaged: false,
        storeSync: null,
        storeImport: "unavailable",
        localizations: [RESULT.localizations[0]],
      }),
    ).toBeNull();
  });

  it("W-LOC-02 lays one row per localization and one cell per market", () => {
    expect(localizationMatrix(RESULT)).toEqual({
      markets: ["us", "mx"],
      suggested: [],
      rows: [
        { localization: "en-US", origin: "home", cells: ["default", null] },
        {
          localization: "es-MX",
          origin: "manual",
          cells: ["additional", "default"],
        },
      ],
    });
  });

  it("W-LOC-03 keeps the matrix for two markets and one localization", () => {
    const grid = localizationMatrix({
      ...RESULT,
      localizations: [RESULT.localizations[0]],
    });

    expect(grid?.rows).toEqual([
      { localization: "en-US", origin: "home", cells: ["default", null] },
    ]);
  });

  it("W-LOC-04 keeps the matrix for one market and two localizations", () => {
    const grid = localizationMatrix({ ...RESULT, markets: ["us"] });

    expect(grid?.rows.map((row) => row.cells.length)).toEqual([1, 1]);
  });

  describe("suggested markets", () => {
    const suggestion = (
      country: string,
      localization: AppStoreLocalization,
      role: LocalizationReadRole = "default",
      tracked = false,
    ): MarketSuggestion => ({
      country,
      localization,
      language: localization.split("-")[0],
      role,
      tracked,
      dailyRequests: { listing: 1, perKeyword: 1 },
    });
    const SHIPS_GERMAN: AppLocalizationsResult = {
      ...RESULT,
      localizations: [
        ...RESULT.localizations,
        item("de", "detected", [], ["uhr"]),
      ],
    };
    const suggestions = (
      ...entries: MarketSuggestion[]
    ): MarketSuggestionsResult => ({
      home: "us",
      languages: ["en", "de", "fr"],
      suggestions: entries,
    });

    it("adds an untracked default reader of a shipped localization as a column", () => {
      const grid = localizationMatrix(
        SHIPS_GERMAN,
        suggestions(
          suggestion("de", "de"),
          suggestion("fr", "fr"),
          suggestion("ca", "fr-CA", "additional"),
        ),
      );

      expect(grid?.suggested).toEqual(["de"]);
      expect(
        grid?.rows.find((row) => row.localization === "de")?.cells,
      ).toEqual([null, null, "default"]);
      expect(
        grid?.rows.find((row) => row.localization === "en-US")?.cells,
      ).toEqual(["default", null, null]);
    });

    it("leaves out a market the app tracks already", () => {
      expect(
        localizationMatrix(
          SHIPS_GERMAN,
          suggestions(suggestion("de", "de", "default", true)),
        )?.suggested,
      ).toEqual([]);
    });

    it("shows at most three suggested markets", () => {
      expect(
        localizationMatrix(
          SHIPS_GERMAN,
          suggestions(
            suggestion("at", "de"),
            suggestion("ch", "de"),
            suggestion("de", "de"),
            suggestion("li", "de"),
          ),
        )?.suggested,
      ).toEqual(["at", "ch", "de"]);
    });

    it("keeps a single market app with one localization without a matrix", () => {
      expect(
        localizationMatrix(
          {
            home: "us",
            markets: ["us"],
            storeManaged: false,
            storeSync: null,
            storeImport: "unavailable",
            localizations: [RESULT.localizations[0]],
          },
          suggestions(suggestion("gb", "en-GB")),
        ),
      ).toBeNull();
    });

    it("names the first suggested market and links to its keywords", () => {
      expect(suggestedHint("app-1", ["ch", "de"])).toEqual({
        text: "Switzerland reads German, French, and Italian.",
        link: "Add CH as a market",
        href: "/apps/app-1/keywords?country=ch",
      });
      expect(suggestedHint("app-1", [])).toBeNull();
    });
  });
});

describe("openLocalization", () => {
  it("W-LOC-05 opens the requested localization when the app ships it", () => {
    expect(openLocalization(RESULT.localizations, "es-MX")).toBe("es-MX");
  });

  it("W-LOC-06 leaves every item closed for a localization the app does not ship", () => {
    expect(openLocalization(RESULT.localizations, "ja")).toBe("");
    expect(openLocalization(RESULT.localizations, null)).toBe("");
  });

  it("W-LOC-07 opens the only localization whatever was requested", () => {
    const only = [RESULT.localizations[0]];

    expect(openLocalization(only, null)).toBe("en-US");
    expect(openLocalization(only, "ja")).toBe("en-US");
  });
});

describe("keywordFieldDraft", () => {
  it("W-LOC-08 counts letters such as ą once", () => {
    const draft = keywordFieldDraft(
      "geoguessr,geoguess,zgadywanka,stolice,miasto,lokalizacja,państwo,podróże,zabytki,odkrywca,kontynenty",
      [],
    );

    expect(draft.used).toBe(100);
    expect(draft.over).toBe(0);
  });

  it("W-LOC-09 counts what the api stores", () => {
    const repeated = keywordFieldDraft("a,".repeat(60), []);
    expect(repeated.phrases).toEqual(["a"]);
    expect(repeated.used).toBe(1);

    const spaced = keywordFieldDraft("fitness, workout, running", []);
    expect(spaced.used).toBe(23);
    expect(spaced.storedAs).toBe("fitness,workout,running");

    const cased = keywordFieldDraft("Fitness,FITNESS, fitness", []);
    expect(cased.used).toBe(7);
    expect(cased.storedAs).toBe("fitness");
  });

  it("shows a field typed with other commas as the keywords it stores", () => {
    const draft = keywordFieldDraft("写真，加工、動画，編集", []);

    expect(draft.phrases).toEqual(["写真", "加工", "動画", "編集"]);
    expect(draft.storedAs).toBe("写真,加工,動画,編集");
    expect(draft.used).toBe(11);
  });

  it("W-LOC-10 counts a character outside the BMP once", () => {
    const draft = keywordFieldDraft("𠮷野家,𪚥𪚥𪚥", []);

    expect(draft.used).toBe(7);
    expect(draft.over).toBe(0);
  });

  it("W-LOC-10 says nothing about how it is stored when the text is already stored form", () => {
    expect(keywordFieldDraft("fitness,workout", []).storedAs).toBeNull();
    expect(keywordFieldDraft("", []).storedAs).toBeNull();
  });

  it("W-LOC-11 sees a change only in the phrases", () => {
    const stored = ["a", "b"];

    expect(keywordFieldDraft("A, B", stored).changed).toBe(false);
    expect(keywordFieldDraft("b,a", stored).changed).toBe(true);
    expect(keywordFieldDraft("a", stored).changed).toBe(true);
    expect(keywordFieldDraft("", stored).changed).toBe(true);
    expect(keywordFieldDraft("", []).changed).toBe(false);
  });
});

describe("savedDescription", () => {
  it("W-LOC-12 describes what a save tracked", () => {
    expect(savedDescription(saved([], []))).toBe("The field is empty.");
    expect(savedDescription(saved(["a", "b"], ["us", "mx"]))).toBe(
      "2 phrases tracked in United States and Mexico",
    );
    expect(savedDescription(saved(["a"], []))).toBe(
      "Its phrases are not tracked in any market",
    );
    expect(savedDescription(saved(["a"], ["mx"], 2))).toBe(
      "1 phrase tracked in Mexico · 2 duplicates removed",
    );
  });
});

describe("upsertLocalization", () => {
  it("W-LOC-13 replaces a saved item where it stood", () => {
    const next = upsertLocalization(
      RESULT,
      item("es-MX", "manual", RESULT.localizations[1].readBy, ["a"]),
    );

    expect(next.localizations.map((entry) => entry.localization)).toEqual([
      "en-US",
      "es-MX",
    ]);
    expect(next.localizations[1].phrases).toEqual(["a"]);
  });

  it("W-LOC-14 inserts a new item by name, the home one first", () => {
    const before = structuredClone(RESULT);

    const next = upsertLocalization(
      upsertLocalization(RESULT, item("en-GB", "manual", [])),
      item("pl", "detected", []),
    );

    expect(next.localizations.map((entry) => entry.localization)).toEqual([
      "en-US",
      "en-GB",
      "pl",
      "es-MX",
    ]);
    expect(RESULT).toEqual(before);
  });
});

describe("unlistedReads", () => {
  const result = (
    markets: string[],
    shipped: AppStoreLocalization[],
  ): AppLocalizationsResult => ({
    home: "us",
    markets,
    storeManaged: false,
    storeSync: null,
    storeImport: "unavailable",
    localizations: shipped.map((localization) =>
      item(localization, "manual", []),
    ),
  });

  it("W-LOC-16 lists the unshipped localizations the markets read, default readers first", () => {
    const reads = unlistedReads(result(["us", "de", "ch"], ["en-US", "fr"]));

    expect(reads.slice(0, 2)).toEqual([
      {
        localization: "de",
        readIn: [reader("de", "default"), reader("ch", "default")],
      },
      { localization: "ar", readIn: [reader("us", "additional", true)] },
    ]);
    expect(reads.map((read) => read.localization)).toEqual([
      "de",
      "ar",
      "zh-Hans",
      "zh-Hant",
      "en-GB",
      "it",
      "ko",
      "pt-BR",
      "ru",
      "es-MX",
      "vi",
    ]);
    expect(reads.find((read) => read.localization === "en-GB")).toEqual({
      localization: "en-GB",
      readIn: [reader("de", "additional"), reader("ch", "additional")],
    });
  });

  it("W-LOC-17 answers nothing when every read localization is shipped", () => {
    expect(unlistedReads(result(["gb"], ["en-US", "en-GB"]))).toEqual([]);
  });
});

describe("readingStorefrontNames", () => {
  it("W-LOC-15 names the storefronts that read a localization", () => {
    expect(readingStorefrontNames("vi")).toEqual(["United States", "Vietnam"]);
    expect(readingStorefrontNames("en-GB")).toHaveLength(5);
    expect(readingStorefrontNames("ja")).toEqual(["Japan"]);
  });
});

describe("editLocalizationHref", () => {
  it("W-LNK-01 links a localization to its item on the metadata page", () => {
    expect(editLocalizationHref("app-1", "es-MX")).toBe(
      "/apps/app-1/metadata?fieldLocale=es-MX#app-localizations",
    );
  });
});

describe("the save review", () => {
  const costly = preview({
    markets: [
      market("us", "additional", ["a", "b"], true),
      market("mx", "default", ["a"]),
    ],
  });

  it("W-SAV-01 saves straight away when nothing is added, dropped or newly tracked", () => {
    expect(shouldConfirmSave(preview({ markets: [US, MX] }))).toBe(false);
  });

  it("W-SAV-02 asks when a phrase is added", () => {
    expect(shouldConfirmSave(preview({ added: ["a"] }))).toBe(true);
  });

  it("W-SAV-03 asks when a phrase is dropped", () => {
    expect(shouldConfirmSave(preview({ dropped: ["a"] }))).toBe(true);
  });

  it("W-SAV-04 asks when a market would track a phrase it does not track yet", () => {
    expect(
      shouldConfirmSave(
        preview({ markets: [market("us", "additional", ["a"], true), MX] }),
      ),
    ).toBe(true);
  });

  it("W-SAV-05 sums the cost of the ticked markets only", () => {
    expect(selectedCost(costly, ["us", "mx"])).toEqual({
      keywordMarkets: 3,
      dailyRequests: 3,
    });
    expect(selectedCost(costly, ["mx"])).toEqual({
      keywordMarkets: 1,
      dailyRequests: 1,
    });
  });

  it("W-SAV-06 costs nothing when no market is ticked", () => {
    expect(selectedCost(costly, [])).toEqual({
      keywordMarkets: 0,
      dailyRequests: 0,
    });
  });

  it("W-SAV-07 words the cost", () => {
    expect(saveCostText({ keywordMarkets: 2, dailyRequests: 2 })).toBe(
      "Adds 2 keyword markets and about 2 store requests a day.",
    );
    expect(saveCostText({ keywordMarkets: 1, dailyRequests: 1 })).toBe(
      "Adds 1 keyword market and about 1 store request a day.",
    );
    expect(saveCostText({ keywordMarkets: 0, dailyRequests: 0 })).toBe(
      "Tracks nothing new.",
    );
  });

  it.each([
    [null, 4, null],
    [
      { used: 6, limit: 10, upgradeTo: "ultimate" as const },
      4,
      {
        text: "10 of 10 keyword markets after saving.",
        over: false,
        upgrade: false,
      },
    ],
    [
      { used: 6, limit: 10, upgradeTo: "ultimate" as const },
      5,
      {
        text: "11 of 10 keyword markets after saving.",
        over: true,
        upgrade: true,
      },
    ],
    [
      { used: 6, limit: 10, upgradeTo: null },
      5,
      {
        text: "11 of 10 keyword markets after saving.",
        over: true,
        upgrade: false,
      },
    ],
    [
      { used: 0, limit: 0, upgradeTo: "indie" as const },
      1,
      {
        text: "Your plan includes no keyword markets.",
        over: true,
        upgrade: true,
      },
    ],
    [
      { used: 0, limit: 0, upgradeTo: "indie" as const },
      0,
      {
        text: "Your plan includes no keyword markets.",
        over: false,
        upgrade: false,
      },
    ],
    [
      { used: 12, limit: 10, upgradeTo: "ultimate" as const },
      0,
      {
        text: "12 of 10 keyword markets after saving.",
        over: false,
        upgrade: false,
      },
    ],
  ])(
    "W-SAV-08 words the plan quota after the save (%j, %d)",
    (quota, keywordMarkets, expected) => {
      expect(
        saveQuotaNotice(quota, {
          keywordMarkets,
          dailyRequests: keywordMarkets,
        }),
      ).toEqual(expected);
    },
  );

  it("W-SAV-09 scores new keywords only when a ticked market tracks a new phrase", () => {
    expect(tracksNewPhrases(costly, ["us"])).toBe(true);
    expect(tracksNewPhrases(costly, [])).toBe(false);
    expect(tracksNewPhrases(preview({ markets: [US, MX] }), ["us", "mx"])).toBe(
      false,
    );
  });

  it("W-SAV-10 words what is added and what leaves the field", () => {
    expect(addedSentence(preview({ added: ["a", "b"] }))).toBe(
      "2 new phrases: a, b",
    );
    expect(addedSentence(preview({ added: ["a"] }))).toBe("1 new phrase: a");
    expect(addedSentence(preview({}))).toBeNull();
    expect(
      droppedSentence(preview({ dropped: ["a", "b"], markets: [US, MX] })),
    ).toBe(
      "2 phrases leave the field and stop being tracked as keyword field phrases in United States and Mexico",
    );
    expect(
      droppedSentence(preview({ dropped: ["a"], markets: [US, MX] })),
    ).toBe(
      "1 phrase leaves the field and stops being tracked as a keyword field phrase in United States and Mexico",
    );
    expect(droppedSentence(preview({ markets: [US, MX] }))).toBeNull();
    expect(droppedSentence(preview({ dropped: ["a", "b"], markets: [] }))).toBe(
      "2 phrases leave the field",
    );
    expect(droppedSentence(preview({ dropped: ["a"], markets: [] }))).toBe(
      "1 phrase leaves the field",
    );
  });
});

describe("adding and removing", () => {
  const home = [item("en-US", "home", [reader("us", "default", true)])];
  const tagsOf = (entries: { localization: string }[]) =>
    entries.map((entry) => entry.localization);

  it("W-ADD-01 groups the languages your markets read apart from the rest", () => {
    const groups = addableGroups(home, ["us", "mx"]);

    expect(groups.read).toContainEqual({
      localization: "es-MX",
      readIn: ["us", "mx"],
    });
    expect(groups.read).toContainEqual({
      localization: "en-GB",
      readIn: ["mx"],
    });
    expect(groups.read).toContainEqual({ localization: "ar", readIn: ["us"] });
    expect(groups.other).toContainEqual({ localization: "ja", readIn: [] });
    expect(groups.other.every((entry) => entry.readIn.length === 0)).toBe(true);
  });

  it("W-ADD-02 leaves out every shipped localization", () => {
    const groups = addableGroups(home, ["us", "mx"]);
    expect(tagsOf([...groups.read, ...groups.other])).not.toContain("en-US");

    const withSpanish = addableGroups(
      [...home, item("es-MX", "manual", [])],
      ["us", "mx"],
    );
    expect(tagsOf([...withSpanish.read, ...withSpanish.other])).not.toContain(
      "es-MX",
    );
  });

  it("W-ADD-03 keeps the alphabetical order of the localization list inside each group", () => {
    expect(tagsOf(addableGroups(home, ["us", "mx"]).read)).toEqual([
      "ar",
      "zh-Hans",
      "zh-Hant",
      "en-GB",
      "fr",
      "ko",
      "pt-BR",
      "ru",
      "es-MX",
      "vi",
    ]);
  });

  it("W-ADD-04 offers everything but the shipped ones when no market reads them", () => {
    const groups = addableGroups(home, []);

    expect(groups.read).toEqual([]);
    expect(groups.other).toHaveLength(49);
  });

  it("W-ADD-05 removes an item and keeps the order of the rest", () => {
    expect(tagsOf(withoutLocalization(RESULT, "es-MX").localizations)).toEqual([
      "en-US",
    ]);
    expect(withoutLocalization(RESULT, "fr")).toEqual(RESULT);
  });

  it("W-ADD-06 says who stops tracking a removed field", () => {
    expect(
      removeDescription(
        item("es-MX", "manual", [
          reader("us", "additional", true),
          reader("mx", "default"),
        ]),
      ),
    ).toBe(
      "Its keyword field is deleted. Its phrases stop being tracked as keyword field phrases in United States and Mexico; phrases you track for another reason stay.",
    );
    expect(removeDescription(item("es-MX", "manual", []))).toBe(
      "Its keyword field is deleted. Phrases you track for another reason stay.",
    );
  });
});

const read = (
  localization: AppStoreLocalization,
  role: LocalizationReadRole,
  shipped: boolean,
  phrases: string[] = [],
): MarketLocalizationRead => ({
  localization,
  role,
  shipped,
  origin: shipped ? "manual" : null,
  phrases,
  charactersUsed: keywordFieldChars(phrases),
  charactersLimit: 100,
});

describe("what a market reads", () => {
  it("W-MKT-01 counts a word once across the localizations a market reads", () => {
    const english = read("en-US", "default", true, ["habit tracker", "streak"]);

    expect(
      uniqueWordCount([
        english,
        read("es-MX", "additional", true, ["hábito", "racha"]),
      ]),
    ).toBe(5);
    expect(
      uniqueWordCount([
        english,
        read("es-MX", "additional", true, ["streak", "racha"]),
      ]),
    ).toBe(4);
  });

  it("W-MKT-02 counts nothing for a market that reads no phrases", () => {
    expect(uniqueWordCount([])).toBe(0);
    expect(
      uniqueWordCount([
        read("ar", "additional", false),
        read("vi", "additional", false),
      ]),
    ).toBe(0);
  });

  it("W-MKT-03 picks the localizations the app does not ship, in read order", () => {
    expect(
      unshippedReads([
        read("en-US", "default", true),
        read("ar", "additional", false),
        read("es-MX", "additional", true),
        read("vi", "additional", false),
      ]).map((entry) => entry.localization),
    ).toEqual(["ar", "vi"]);
  });

  it("W-MKT-04 asks the api about the home market and about storefronts only", () => {
    expect(hasMarketReads("us", "us")).toBe(true);
    expect(hasMarketReads("us", "pl")).toBe(true);
    expect(hasMarketReads("us", "zz")).toBe(false);
    expect(hasMarketReads("uk", "uk")).toBe(true);
  });

  it("W-MKT-05 asks about localizations only for a primary App Store app", () => {
    expect(ownsKeywordFields({ store: "APP_STORE" })).toBe(true);
    expect(ownsKeywordFields({ store: "APP_STORE", isCompetitor: false })).toBe(
      true,
    );
    expect(ownsKeywordFields({ store: "APP_STORE", isCompetitor: true })).toBe(
      false,
    );
    expect(ownsKeywordFields({ store: "GOOGLE_PLAY" })).toBe(false);
  });

  it("W-LNK-02 links to the localizations section of the metadata page", () => {
    expect(localizationsSectionHref("app-1")).toBe(
      "/apps/app-1/metadata#app-localizations",
    );
  });
});

describe("localizationsPollInterval", () => {
  const result = (
    storeImport: StoreImportState,
    at: string | null,
    error: string | null = null,
  ): Pick<AppLocalizationsResult, "storeImport" | "storeSync"> => ({
    storeImport,
    storeSync: { at, version: null, error },
  });

  it("W-IMP-01 polls a following app until its first read lands, within the budget", () => {
    expect(localizationsPollInterval(result("following", null), 0)).toBe(
      LOCALIZATIONS_POLL_MS,
    );
    expect(
      localizationsPollInterval(
        result("following", null),
        LOCALIZATIONS_POLL_LIMIT - 1,
      ),
    ).toBe(LOCALIZATIONS_POLL_MS);
    expect(
      localizationsPollInterval(
        result("following", null),
        LOCALIZATIONS_POLL_LIMIT,
      ),
    ).toBe(false);
  });

  it("W-IMP-02 stops once the first read is stored or an error explains its absence", () => {
    expect(
      localizationsPollInterval(result("following", "2026-10-31T12:00:00Z"), 0),
    ).toBe(false);
    expect(
      localizationsPollInterval(
        result(
          "following",
          null,
          "App Store Connect has no released iOS version for this app yet",
        ),
        0,
      ),
    ).toBe(false);
    expect(localizationsPollInterval(result("available", null), 0)).toBe(false);
    expect(localizationsPollInterval(result("paused", null), 0)).toBe(false);
    expect(localizationsPollInterval(undefined, 0)).toBe(false);
  });

  it("polls while the native localizations are still being read, within the budget", () => {
    const reading = { ...result("unavailable", null), pending: true };

    expect(localizationsPollInterval(reading, 0)).toBe(LOCALIZATIONS_POLL_MS);
    expect(
      localizationsPollInterval(reading, LOCALIZATIONS_POLL_LIMIT - 1),
    ).toBe(LOCALIZATIONS_POLL_MS);
    expect(localizationsPollInterval(reading, LOCALIZATIONS_POLL_LIMIT)).toBe(
      PENDING_READ_SLOW_POLL_MS,
    );
  });

  it("keeps polling slowly while a read starts after the fast budget is spent", () => {
    const reading = { ...result("unavailable", null), pending: true };
    const settled = { ...result("unavailable", null), pending: false };

    expect(
      localizationsPollInterval(reading, LOCALIZATIONS_POLL_LIMIT * 3),
    ).toBe(PENDING_READ_SLOW_POLL_MS);
    expect(
      localizationsPollInterval(settled, LOCALIZATIONS_POLL_LIMIT * 3),
    ).toBe(false);
  });

  it("stops once the native localizations are read or the flag is absent", () => {
    expect(
      localizationsPollInterval(
        { ...result("unavailable", null), pending: false },
        0,
      ),
    ).toBe(false);
    expect(localizationsPollInterval(result("unavailable", null), 0)).toBe(
      false,
    );
  });
});

describe("unlistedHome", () => {
  const homeIn = (home: string, localization: AppStoreLocalization) => ({
    home,
    localizations: [item(localization, "home", [])],
  });

  it.each([
    ["de", "en-US", "en-US"],
    ["de", "pl", "pl"],
    ["de", "en-GB", null],
    ["pl", "pl", null],
    ["zz", "en-GB", null],
  ] as const)(
    "names a %s home localization %s the storefront does not list: %s",
    (home, localization, expected) => {
      expect(unlistedHome(homeIn(home, localization))).toBe(expected);
    },
  );

  it("names nothing without a home item", () => {
    expect(unlistedHome({ home: "de", localizations: [] })).toBeNull();
  });
});
