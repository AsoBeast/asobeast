import type {
  CompetitorAnalysis,
  CompetitorDiscovery,
  ShelfPresence,
  ShelfPresencePage,
} from "@asobeast/shared";
import {
  APP_1_ANALYSIS,
  CROWDED_ICON_URL,
  CROWDED_RIVALS,
} from "./fixtures.mts";

const RTL_TITLE = "مؤقت التركيز";
const LONG_TITLE = "Rival Focus Timer Pro: Deep Work";
const SPECIAL_TITLES: readonly string[] = [RTL_TITLE, LONG_TITLE];

export const NOT_COMPARED_ANALYSIS: CompetitorAnalysis = {
  ...APP_1_ANALYSIS,
  gaps: {
    ...APP_1_ANALYSIS.gaps,
    keywordGaps: [],
    winnable: [],
    threats: [],
    lead: [],
    coverage: {
      competitors: 1,
      delisted: 0,
      markets: [{ country: "us", keywords: 5, compared: 0 }],
    },
  },
};

export const COMPETITOR_GAP_STATES: Record<string, CompetitorAnalysis> = {
  "not-compared": NOT_COMPARED_ANALYSIS,
  "new-rival": {
    ...APP_1_ANALYSIS,
    positionMap: [
      ...APP_1_ANALYSIS.positionMap,
      {
        appId: "comp-new",
        name: "New Rival",
        isYou: false,
        visibility: 0,
        ratingAvg: 4.1,
        checked: false,
      },
    ],
  },
};

const [YOUR_LISTING] = APP_1_ANALYSIS.metadataComparison;
const [YOUR_POINT] = APP_1_ANALYSIS.positionMap;

export const CROWDED_ANALYSIS: CompetitorAnalysis = {
  ...APP_1_ANALYSIS,
  metadataComparison: [
    YOUR_LISTING,
    ...CROWDED_RIVALS.map(({ id, name }, index) => {
      const title = SPECIAL_TITLES[index] ?? name;
      return {
        appId: id,
        name,
        isYou: false,
        title,
        titleChars: title.length,
        subtitle: index % 3 === 0 ? null : "Deep work timer",
        subtitleChars: index % 3 === 0 ? 0 : 15,
      };
    }),
  ],
  positionMap: [
    YOUR_POINT,
    ...CROWDED_RIVALS.map(({ id, name }, index) => ({
      appId: id,
      name,
      isYou: false,
      visibility: Math.round((88.4 - index * 7.3) * 10) / 10,
      ratingAvg: index === 2 ? null : Math.round((4.8 - index * 0.1) * 10) / 10,
    })),
  ],
};

export function withDiscoveryIcons(
  discovery: CompetitorDiscovery,
): CompetitorDiscovery {
  return {
    ...discovery,
    items: discovery.items.map((item) => ({
      ...item,
      iconUrl: CROWDED_ICON_URL,
    })),
  };
}

export const FAIL_CHANGES_COOKIE = "e2e_fail_changes";

export const SHELF_STATE_COOKIE = "e2e_shelf_state";

const shelfPage = (
  overrides: Partial<ShelfPresencePage>,
): ShelfPresencePage => ({
  appId: "comp-shelf",
  storeAppId: "777000111",
  name: "Shelf Rival",
  iconUrl: CROWDED_ICON_URL,
  capturedOn: null,
  shelfSize: null,
  position: null,
  firstSeenOn: null,
  lastSeenOn: null,
  ...overrides,
});

const SHELF_AS_OF = "2026-12-01";

export const SHELF_MIXED: ShelfPresence = {
  appId: "app-1",
  country: "us",
  asOf: SHELF_AS_OF,
  pagesRead: 4,
  onPages: 2,
  pages: [
    shelfPage({
      appId: "comp-shelf-1",
      storeAppId: "777000111",
      name: "Shelf Rival One",
      capturedOn: SHELF_AS_OF,
      shelfSize: 10,
      position: 1,
      firstSeenOn: "2026-11-18",
      lastSeenOn: SHELF_AS_OF,
    }),
    shelfPage({
      appId: "comp-shelf-2",
      storeAppId: "777000222",
      name: "Shelf Rival Two",
      capturedOn: SHELF_AS_OF,
      shelfSize: 10,
      position: 2,
      firstSeenOn: "2026-11-24",
      lastSeenOn: SHELF_AS_OF,
    }),
    shelfPage({
      appId: "comp-shelf-3",
      storeAppId: "777000333",
      name: "Quiet Rival",
      capturedOn: SHELF_AS_OF,
      shelfSize: 12,
    }),
    shelfPage({
      appId: "comp-shelf-4",
      storeAppId: "777000444",
      name: "Fading Rival",
      iconUrl: null,
      capturedOn: "2026-11-30",
      shelfSize: 12,
      firstSeenOn: "2026-11-10",
      lastSeenOn: "2026-11-30",
    }),
    shelfPage({
      appId: "comp-shelf-5",
      storeAppId: "777000555",
      name: "Unread Rival",
      iconUrl: null,
    }),
  ],
};

export const SHELF_NONE: ShelfPresence = {
  appId: "app-1",
  country: "us",
  asOf: SHELF_AS_OF,
  pagesRead: 3,
  onPages: 0,
  pages: [
    shelfPage({
      appId: "comp-shelf-1",
      name: "Quiet Rival",
      capturedOn: SHELF_AS_OF,
      shelfSize: 10,
    }),
    shelfPage({
      appId: "comp-shelf-2",
      name: "Other Quiet Rival",
      capturedOn: SHELF_AS_OF,
      shelfSize: 12,
    }),
    shelfPage({
      appId: "comp-shelf-3",
      name: "Third Quiet Rival",
      iconUrl: null,
      capturedOn: SHELF_AS_OF,
      shelfSize: 8,
    }),
  ],
};

export const SHELF_UNREAD: ShelfPresence = {
  appId: "app-1",
  country: "us",
  asOf: null,
  pagesRead: 0,
  onPages: 0,
  pages: [
    shelfPage({ appId: "comp-shelf-1", name: "Shelf Rival One" }),
    shelfPage({
      appId: "comp-shelf-2",
      name: "Shelf Rival Two",
      iconUrl: null,
    }),
  ],
};

export const SHELF_EMPTY: ShelfPresence = {
  appId: "app-1",
  country: "us",
  asOf: null,
  pagesRead: 0,
  onPages: 0,
  pages: [],
};

export function shelfPresenceOf(state: string | undefined): ShelfPresence {
  if (state === "mixed") return SHELF_MIXED;
  if (state === "none") return SHELF_NONE;
  if (state === "unread") return SHELF_UNREAD;
  return SHELF_EMPTY;
}
