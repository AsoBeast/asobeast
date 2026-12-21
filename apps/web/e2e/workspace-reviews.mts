import {
  QUERY_BOUNDS,
  replyStateOf,
  REVIEW_REPLY_STATES,
  type AppFolder,
  type AppListItem,
  type ReviewItem,
  type ReviewList,
  type ReviewReplyItem,
  type ReviewReplyState,
  type ReviewReplyStats,
  type WorkspaceReviewItem,
  type WorkspaceReviewList,
} from "@asobeast/shared";
import {
  APP_1,
  APP_1_DETAIL,
  APP_GP_DETAIL,
  DATASETS,
  INITIAL_APPS,
  utcTimestampDaysAgo,
} from "./fixtures.mts";
import {
  byLowest,
  replyStatsOf,
  resetReviewReplies,
  withReply,
} from "./review-replies.mts";

export const REVIEW_QUEUE_COOKIE = "e2e_review_queue";

export const QUEUE_APP = "app-queue";
export const QUEUE_PLAY_APP = "app-queue-play";
export const QUEUE_FOLDER: AppFolder = {
  id: "folder-queue",
  name: "Games",
  appCount: 1,
  createdAt: utcTimestampDaysAgo(30),
};
export const MANY_REVIEWS = 120;
export const SHORT_PAGE = 3;

const QUIET_APP = "app-queue-quiet";
const OLD_APP = "app-queue-old";
const FOCUS_APP = "app-queue-focus";
const ANSWERED_APP = "app-queue-answered";
const MANY_APPS = ["app-queue-many", "app-queue-many-play"] as const;

interface QueueApp {
  item: AppListItem;
  reviews: readonly ReviewItem[];
}

interface QueueState {
  apps: readonly QueueApp[];
  folders: readonly AppFolder[];
  pageSize?: number;
}

const reply = (text: string, repliedDaysAgo?: number): ReviewReplyItem => ({
  text,
  tone: null,
  model: null,
  generatedAt: null,
  updatedAt: utcTimestampDaysAgo(1),
  repliedAt:
    repliedDaysAgo === undefined ? null : utcTimestampDaysAgo(repliedDaysAgo),
});

const review = (
  id: string,
  [score, daysAgo]: readonly [score: number, daysAgo: number],
  text: string,
  over: Partial<ReviewItem> = {},
): ReviewItem => ({
  id,
  reviewId: `store-${id}`,
  userName: `Author ${id}`,
  score,
  title: null,
  text,
  version: "1.0.0",
  reviewedAt: utcTimestampDaysAgo(daysAgo),
  repliedAt: null,
  replyText: null,
  reply: null,
  ...over,
});

const queueApp = (
  id: string,
  over: Partial<AppListItem>,
  reviews: readonly ReviewItem[],
): QueueApp => {
  const item: AppListItem = { ...APP_1, id, ...over };
  const play = item.store === "GOOGLE_PLAY";
  const list: ReviewList = {
    reviews: [...reviews],
    total: reviews.length,
    versions: ["1.0.0"],
  };
  DATASETS[id] = {
    ...DATASETS[play ? "app-gp" : "app-1"],
    detail: {
      ...(play ? APP_GP_DETAIL : APP_1_DETAIL),
      id,
      name: item.name,
      country: item.country,
    },
    reviews: list,
  };
  return { item, reviews };
};

const manyReviews = Array.from({ length: MANY_REVIEWS }, (_, index) =>
  review(
    `many-${String(index + 1).padStart(3, "0")}`,
    [1 + Math.floor(index / 24), 1 + (index % 24)],
    `Long list review ${index + 1}`,
  ),
);

const MANY: readonly QueueApp[] = MANY_APPS.map((id, side) =>
  queueApp(
    id,
    side === 0
      ? { name: "Nimbus Notes" }
      : { name: "Tile Quest", store: "GOOGLE_PLAY", country: "de" },
    manyReviews.filter((_, index) => index % MANY_APPS.length === side),
  ),
);

const LAB: readonly QueueApp[] = [
  queueApp(QUEUE_APP, { name: "Nimbus Notes", folderId: QUEUE_FOLDER.id }, [
    review("lab-1", [1, 2], "Notes vanish after the update."),
    review("lab-2", [2, 3], "Sync is slow."),
    review("lab-3", [5, 1], "My favourite notes app."),
    review("lab-4", [3, 6], "Good, but no dark mode.", {
      reply: reply("Dark mode is in version 2.", 2),
    }),
    review("lab-5", [1, 120], "Old complaint about login."),
  ]),
  queueApp(
    QUEUE_PLAY_APP,
    { name: "Tile Quest", store: "GOOGLE_PLAY", country: "de" },
    [
      review("lab-6", [1, 4], "Too many ads between levels."),
      review("lab-7", [3, 1], "Better now, still drains the battery.", {
        repliedAt: utcTimestampDaysAgo(3),
        replyText: "The next version uses less power.",
      }),
      review("lab-8", [4, 5], "Fun puzzles.", { reply: reply("Thank you!") }),
      review("lab-9", [2, 7], "Level 12 is broken.", {
        repliedAt: utcTimestampDaysAgo(2),
        replyText: "Level 12 works again.",
      }),
    ],
  ),
];

const alone = (
  id: string,
  reviews: readonly ReviewItem[],
): readonly QueueApp[] => [queueApp(id, { name: "Nimbus Notes" }, reviews)];

const STATES: Record<string, QueueState> = {
  lab: { apps: LAB, folders: [QUEUE_FOLDER] },
  many: { apps: MANY, folders: [] },
  short: { apps: MANY, folders: [], pageSize: SHORT_PAGE },
  focus: {
    apps: alone(FOCUS_APP, [
      review("focus-1", [1, 2], "The timer stops."),
      review("focus-2", [2, 3], "The sounds are too loud."),
    ]),
    folders: [],
  },
  paged: { apps: LAB, folders: [QUEUE_FOLDER], pageSize: SHORT_PAGE },
  old: {
    apps: alone(OLD_APP, [review("old-1", [2, 200], "Asked last spring.")]),
    folders: [],
  },
  answered: {
    apps: alone(ANSWERED_APP, [
      review("answered-1", [4, 3], "Nice.", { reply: reply("Thank you!", 1) }),
    ]),
    folders: [],
  },
  none: { apps: alone(QUIET_APP, []), folders: [] },
  "no-apps": { apps: [], folders: [] },
};

export const queueStateOf = (
  cookie: string | undefined,
): QueueState | undefined => STATES[cookie ?? ""];

const everyApp = (): readonly QueueApp[] =>
  INITIAL_APPS.map((item) => ({
    item,
    reviews: DATASETS[item.id].reviews.reviews,
  }));

const byNewest = (a: ReviewItem, b: ReviewItem) =>
  (b.reviewedAt ?? "").localeCompare(a.reviewedAt ?? "");

const listOf = (query: URLSearchParams, name: string): string[] =>
  (query.get(name) ?? "").split(",").filter(Boolean);

const matchesApp = (item: AppListItem, query: URLSearchParams): boolean => {
  const ids = listOf(query, "appId");
  const store = query.get("store");
  const folder = query.get("folderId");
  return (
    (ids.length === 0 || ids.includes(item.id)) &&
    (!store || item.store === store) &&
    (!folder || item.folderId === folder)
  );
};

const queuedIn = ({ item, reviews }: QueueApp): WorkspaceReviewItem[] =>
  reviews.map((each) => ({
    ...withReply(item.id, each),
    app: {
      id: item.id,
      name: item.name,
      iconUrl: item.iconUrl,
      store: item.store,
      storeAppId: DATASETS[item.id].detail.storeAppId,
      country: item.country,
    },
  }));

const reviewsOfApps = (
  state: QueueState | undefined,
  query: URLSearchParams,
): WorkspaceReviewItem[] =>
  (state?.apps ?? everyApp())
    .filter(({ item }) => matchesApp(item, query))
    .flatMap(queuedIn);

export const workspaceReplyStats = (
  state: QueueState | undefined,
  query: URLSearchParams,
  times: string | undefined,
): ReviewReplyStats => replyStatsOf(reviewsOfApps(state, query), query, times);

export function listWorkspaceReviews(
  state: QueueState | undefined,
  query: URLSearchParams,
): WorkspaceReviewList {
  const score = query.get("score");
  const from = query.get("from");
  const states = listOf(query, "replyState");
  const matching = reviewsOfApps(state, query).filter(
    (each) =>
      (!score || each.score === Number(score)) &&
      (!from || (each.reviewedAt ?? "") >= from),
  );
  const countOf = (target: ReviewReplyState) =>
    matching.filter((each) => replyStateOf(each) === target).length;
  const [needsReply, drafted, replied, updated] =
    REVIEW_REPLY_STATES.map(countOf);
  const bySort = query.get("sort") === "lowest" ? byLowest : byNewest;
  const ordered = matching.sort(
    (a, b) => bySort(a, b) || b.id.localeCompare(a.id),
  );
  const cursor = query.get("cursor");
  const remaining = ordered
    .slice(ordered.findIndex((each) => each.id === cursor) + 1)
    .filter(
      (each) => states.length === 0 || states.includes(replyStateOf(each)),
    );
  const limit = Math.min(
    Number(query.get("limit") ?? QUERY_BOUNDS.reviewsLimit.default),
    state?.pageSize ?? QUERY_BOUNDS.reviewsLimit.max,
  );
  const reviews = remaining.slice(0, limit);
  return {
    reviews,
    nextCursor:
      remaining.length > limit ? reviews[reviews.length - 1].id : null,
    counts: { needsReply, drafted, replied, updated },
  };
}

export function resetWorkspaceReviews(): void {
  for (const { apps } of Object.values(STATES)) {
    for (const { item } of apps) resetReviewReplies(item.id);
  }
}
