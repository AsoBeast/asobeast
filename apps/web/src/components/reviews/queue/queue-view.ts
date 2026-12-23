import type { inferParserType } from "nuqs";
import {
  REVIEW_LIST_APPS_MAX,
  REVIEW_REPLY_STATES,
  replyStateOf,
  type AppListItem,
  type ReviewItem,
  type ReviewReplyCounts,
  type ReviewReplyState,
  type WorkspaceReviewItem,
} from "@asobeast/shared";
import type {
  WorkspaceReplyStatsFilters,
  WorkspaceReviewFilters,
} from "@/lib/queries";
import { rangeLabel } from "@/lib/ranges";
import { COUNT_OF } from "@/lib/review-reply-cache";
import {
  ANY_TIME,
  type ReviewQueueName,
  type reviewQueueParsers,
} from "@/lib/search-params";

type ReviewQueueSearch = inferParserType<typeof reviewQueueParsers>;

export type ReviewQueueView = Omit<ReviewQueueSearch, "reply">;

export const ANY_APP = { app: null, store: null, folder: null } as const;

export const CLEARED_QUEUE = {
  ...ANY_APP,
  queue: null,
  score: null,
  since: null,
  sort: null,
} as const;

export const QUEUE_STATES: Record<
  ReviewQueueName,
  readonly ReviewReplyState[]
> = {
  waiting: ["needs_reply", "updated"],
  drafts: ["drafted"],
  replied: ["replied"],
  all: REVIEW_REPLY_STATES,
};

export const queueView = ({
  queue,
  app,
  store,
  folder,
  score,
  since,
  sort,
}: ReviewQueueSearch): ReviewQueueView => ({
  queue,
  app: app.filter(Boolean).slice(0, REVIEW_LIST_APPS_MAX),
  store,
  folder,
  score,
  since,
  sort,
});

export const queueStatsFilters = ({
  app,
  store,
  folder,
  since,
}: ReviewQueueView): WorkspaceReplyStatsFilters => ({
  ...(app.length > 0 ? { appId: [...app].sort() } : {}),
  ...(store ? { store } : {}),
  ...(folder ? { folderId: folder } : {}),
  ...(since === ANY_TIME ? {} : { since }),
});

export const queueFilters = (
  view: ReviewQueueView,
): WorkspaceReviewFilters => ({
  ...queueStatsFilters(view),
  ...(view.score === null ? {} : { score: view.score }),
  ...(view.queue === "all"
    ? {}
    : { replyState: [...QUEUE_STATES[view.queue]] }),
  sort: view.sort,
});

type ScopedApp = Pick<AppListItem, "id" | "store" | "folderId">;

export const appsInView = <App extends ScopedApp>(
  apps: readonly App[],
  { app, store, folder }: ReviewQueueView,
): App[] =>
  apps.filter(
    (each) =>
      (app.length === 0 || app.includes(each.id)) &&
      (!store || each.store === store) &&
      (!folder || each.folderId === folder),
  );

const countIn = (counts: ReviewReplyCounts, queue: ReviewQueueName): number =>
  QUEUE_STATES[queue].reduce((sum, state) => sum + counts[COUNT_OF[state]], 0);

export const queueCounts = (
  counts: ReviewReplyCounts,
): Record<ReviewQueueName, number> => ({
  waiting: countIn(counts, "waiting"),
  drafts: countIn(counts, "drafts"),
  replied: countIn(counts, "replied"),
  all: countIn(counts, "all"),
});

export const inQueue = (review: ReviewItem, queue: ReviewQueueName): boolean =>
  QUEUE_STATES[queue].includes(replyStateOf(review));

export const leavingReviews = (
  rows: readonly WorkspaceReviewItem[],
  queue: ReviewQueueName,
): string[] => rows.filter((row) => !inQueue(row, queue)).map(({ id }) => id);

export const shownReviews = (
  rows: readonly WorkspaceReviewItem[],
  queue: ReviewQueueName,
  left: ReadonlySet<string>,
): WorkspaceReviewItem[] =>
  rows.filter((row) => !left.has(row.id) || inQueue(row, queue));

export function departedReviews(
  left: ReadonlySet<string>,
  rows: readonly WorkspaceReviewItem[],
  queue: ReviewQueueName,
  replying: boolean,
): ReadonlySet<string> {
  const leaving = leavingReviews(rows, queue);
  const departed = new Set(
    replying ? leaving.filter((id) => left.has(id)) : leaving,
  );
  const unchanged =
    departed.size === left.size && [...departed].every((id) => left.has(id));
  return unchanged ? left : departed;
}

export function nextShown(
  rows: readonly WorkspaceReviewItem[],
  shown: readonly WorkspaceReviewItem[],
  id: string,
): string | undefined {
  const after = rows.slice(rows.findIndex((row) => row.id === id) + 1);
  return after.find((row) => shown.includes(row))?.id;
}

const answerable = (queue: ReviewQueueName): ReviewQueueName =>
  queue === "all" ? "waiting" : queue;

export function moreInQueue(
  rows: readonly WorkspaceReviewItem[],
  counts: ReviewReplyCounts,
  queue: ReviewQueueName,
): boolean {
  if (queue !== "all") return true;
  const wanted = answerable(queue);
  const loaded = rows.filter((row) => inQueue(row, wanted)).length;
  return countIn(counts, wanted) > loaded;
}

export function nextInQueue(
  rows: readonly WorkspaceReviewItem[],
  id: string,
  queue: ReviewQueueName,
): string | null {
  const current = rows.findIndex((row) => row.id === id);
  if (current === -1) return null;
  const wanted = answerable(queue);
  return (
    rows.slice(current + 1).find((row) => inQueue(row, wanted))?.id ?? null
  );
}

export const periodWords = (since: ReviewQueueView["since"]): string =>
  since === ANY_TIME ? "Any time" : rangeLabel(since);

const EMPTY_TAB = {
  waiting: "all-answered",
  drafts: "no-drafts",
  replied: "none-replied",
  all: "no-match",
} as const satisfies Record<ReviewQueueName, string>;

export type EmptyTab = Exclude<(typeof EMPTY_TAB)[ReviewQueueName], "no-match">;

export type EmptyQueue =
  "no-apps" | "no-reviews" | "nothing-recent" | "no-match" | EmptyTab;

export function emptyQueue({
  apps,
  view,
  counts,
  anyStored,
}: {
  apps: number;
  view: ReviewQueueView;
  counts: ReviewReplyCounts;
  anyStored: boolean;
}): EmptyQueue {
  if (apps === 0) return "no-apps";
  const { app, store, folder, score } = view;
  if (app.length > 0 || store || folder || score !== null) return "no-match";
  if (queueCounts(counts).all > 0) return EMPTY_TAB[view.queue];
  return view.since !== ANY_TIME && anyStored ? "nothing-recent" : "no-reviews";
}
