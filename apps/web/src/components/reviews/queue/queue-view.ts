import type { inferParserType } from "nuqs";
import {
  REVIEW_LIST_APPS_MAX,
  REVIEW_REPLY_STATES,
  replyStateOf,
  type ReviewItem,
  type ReviewReplyCounts,
  type ReviewReplyState,
  type WorkspaceReviewItem,
} from "@asobeast/shared";
import type { WorkspaceReviewFilters } from "@/lib/queries";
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

export function queueFilters({
  queue,
  app,
  store,
  folder,
  score,
  since,
  sort,
}: ReviewQueueView): WorkspaceReviewFilters {
  return {
    ...(app.length > 0 ? { appId: [...app].sort() } : {}),
    ...(store ? { store } : {}),
    ...(folder ? { folderId: folder } : {}),
    ...(score === null ? {} : { score }),
    ...(queue === "all" ? {} : { replyState: [...QUEUE_STATES[queue]] }),
    ...(since === ANY_TIME ? {} : { since }),
    sort,
  };
}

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

export type EmptyQueue =
  "no-apps" | "no-reviews" | "nothing-recent" | "no-match" | "all-answered";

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
  if (queueCounts(counts).all > 0) {
    return view.queue === "waiting" ? "all-answered" : "no-match";
  }
  return view.since !== ANY_TIME && anyStored ? "nothing-recent" : "no-reviews";
}
