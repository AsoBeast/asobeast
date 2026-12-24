import {
  type ApiErrorEnvelope,
  countChars,
  countMaxLengthChars,
  QUERY_BOUNDS,
  REVIEW_REPLY_GUIDELINES_MAX,
  REVIEW_REPLY_LIMITS,
  replyStateOf,
  type ReviewItem,
  type ReviewList,
  type ReviewReplyBulkMarkRequest,
  type ReviewReplyBulkMarkResult,
  type ReviewReplyDraftRequest,
  type ReviewReplyDraftResult,
  type ReviewReplyItem,
  type ReviewReplyPatchRequest,
  type ReviewReplyPostRequest,
  type ReviewReplyPostResult,
  type ReviewReplyState,
  type ReviewReplyStats,
  type ReviewTranslation,
  type Store,
  KEPT_REPLY_CHANGED,
  type KeptReplyChangedDetail,
  STORE_REPLY_CHANGED,
  type StoreReplyChangedDetail,
  UNKNOWN_LANGUAGE,
} from "@asobeast/shared";

const DEFAULT_LIMIT = 50;

const replies = new Map<string, ReviewReplyItem | null>();
const guidelines = new Map<string, string>();
const translations = new Map<string, ReviewTranslation>();
const storeSides = new Map<
  string,
  Pick<ReviewItem, "repliedAt" | "replyText">
>();

export const REPLY_POST_COOKIE = "e2e_reply_post";
export const REPLY_STATS_COOKIE = "e2e_reply_stats";
export const REPLY_POSTER = "owner@example.com";
export const LIVE_REPLY =
  "Hi Jordan, this is Sam from support. We are on it and will write again tomorrow.";
export const LATER_LIVE_REPLY =
  "Hi Jordan, Sam again. The fix is in review at the store now.";
export const STORE_REPLY_REFUSAL =
  "The reply in the store is not the one AsoBeast knew, so nothing was posted.";
export const PLAY_NO_WITHDRAW =
  "Google Play offers no way to remove a reply through its API. Edit or remove it in Play Console.";

const POST_FAILURES = new Map(
  Object.entries({
    forbidden: {
      status: 403,
      message:
        "This App Store Connect key cannot respond to reviews. Connect a key with the Admin or Customer Support role.",
    },
    refused: {
      status: 422,
      message:
        "App Store Connect refused the reply: This review already has a response.",
    },
    missing: {
      status: 404,
      message:
        "This review was not found in App Store Connect. Apple's feed and App Store Connect can disagree for a few days.",
    },
    unreachable: {
      status: 502,
      message: "App Store Connect did not answer: connection refused",
    },
    ratelimited: {
      status: 429,
      message: "App Store Connect asked to slow down. Try again in 1 minute.",
    },
  }),
);

type StoredStoreReply = ReviewItem["replyText"];

function storeReplyAfter(
  outcome: string,
  stored: StoredStoreReply,
): StoredStoreReply {
  switch (outcome) {
    case "changed":
      return LIVE_REPLY;
    case "changed-twice":
      return stored === LIVE_REPLY || stored === LATER_LIVE_REPLY
        ? LATER_LIVE_REPLY
        : LIVE_REPLY;
    case "removed":
      return null;
    default:
      return undefined;
  }
}

const keyOf = (appId: string, reviewId: string) => `${appId}:${reviewId}`;

const storeLabel = (store: Store) =>
  store === "GOOGLE_PLAY" ? "Google Play" : "App Store";

type ChangedReply = Pick<ApiErrorEnvelope, "storeReply" | "keptReply">;

export class ReplyRefusal extends Error {
  readonly status: number;
  readonly storeReply?: StoreReplyChangedDetail;
  readonly keptReply?: KeptReplyChangedDetail;

  constructor(
    message: string,
    status = 400,
    { storeReply, keptReply }: ChangedReply = {},
  ) {
    super(message);
    this.status = status;
    this.storeReply = storeReply;
    this.keptReply = keptReply;
  }
}

export function withReply(appId: string, review: ReviewItem): ReviewItem {
  const key = keyOf(appId, review.id);
  const translation = translations.get(key);
  return {
    ...review,
    ...storeSides.get(key),
    ...(replies.has(key) ? { reply: replies.get(key) } : {}),
    ...(translation ? { translation } : {}),
  };
}

export const byLowest = (a: ReviewItem, b: ReviewItem) =>
  a.score - b.score || (b.reviewedAt ?? "").localeCompare(a.reviewedAt ?? "");

export function listReviews(
  appId: string,
  list: ReviewList,
  query: URLSearchParams,
): ReviewList {
  const score = query.get("score");
  const version = query.get("version");
  const from = query.get("from");
  const state = query.get("replyState") as ReviewReplyState | null;
  const limit = Number(query.get("limit") ?? DEFAULT_LIMIT);
  const matching = list.reviews
    .map((review) => withReply(appId, review))
    .filter(
      (review) =>
        (!score || review.score === Number(score)) &&
        (!version || review.version === version) &&
        (!from || (review.reviewedAt ?? "") >= from),
    );
  const countOf = (target: ReviewReplyState) =>
    matching.filter((review) => replyStateOf(review) === target).length;
  const listed = matching.filter(
    (review) => !state || replyStateOf(review) === state,
  );
  const sorted =
    query.get("sort") === "lowest" ? [...listed].sort(byLowest) : listed;
  return {
    reviews: sorted.slice(0, limit),
    total: listed.length,
    versions: list.versions,
    counts: {
      needsReply: countOf("needs_reply"),
      drafted: countOf("drafted"),
      replied: countOf("replied"),
      updated: countOf("updated"),
    },
  };
}

type ReplyTimes = Pick<ReviewReplyStats, "timedReplies" | "medianReplySeconds">;

const REPLY_TIMES: Record<string, ReplyTimes> = {
  time: { timedReplies: 24, medianReplySeconds: 50_400 },
  few: { timedReplies: 4, medianReplySeconds: null },
};
const NO_REPLY_TIME: ReplyTimes = { timedReplies: 0, medianReplySeconds: null };

const hasReply = (review: ReviewItem): boolean =>
  ["replied", "updated"].includes(replyStateOf(review));

const repliesIn = (reviews: readonly ReviewItem[]) => ({
  reviews: reviews.length,
  replied: reviews.filter(hasReply).length,
});

export function replyStatsOf(
  reviews: readonly ReviewItem[],
  query: URLSearchParams,
  times: string | undefined,
): ReviewReplyStats {
  const from = query.get("from");
  const written = reviews.filter(
    ({ reviewedAt }) => !from || (reviewedAt ?? "") >= from,
  );
  return {
    ...repliesIn(written),
    byScore: [5, 4, 3, 2, 1].map((score) => ({
      score,
      ...repliesIn(written.filter((review) => review.score === score)),
    })),
    ...(REPLY_TIMES[times ?? ""] ?? NO_REPLY_TIME),
  };
}

export function findReview(
  appId: string,
  list: ReviewList,
  reviewId: string,
): ReviewItem | undefined {
  const review = list.reviews.find((candidate) => candidate.id === reviewId);
  return review && withReply(appId, review);
}

export function patchReply(
  appId: string,
  store: Store,
  review: ReviewItem,
  body: ReviewReplyPatchRequest,
): ReviewReplyItem {
  const text = body.text?.trim();
  if (text !== undefined) {
    if (text === "" && body.replied !== true) {
      throw new ReplyRefusal("A reply needs some text");
    }
    const limit = REVIEW_REPLY_LIMITS[store];
    if (countChars(text) > limit) {
      throw new ReplyRefusal(
        `A ${storeLabel(store)} reply is at most ${limit} characters`,
      );
    }
  }
  const current = review.reply ?? null;
  const kept = current?.text ?? "";
  if (
    body.shownText !== undefined &&
    (text !== undefined || body.replied) &&
    kept !== body.shownText &&
    kept !== text
  ) {
    throw new ReplyRefusal("The saved reply changed.", 409, {
      keptReply: { code: KEPT_REPLY_CHANGED, text: kept || null, review },
    });
  }
  const now = new Date().toISOString();
  const next: ReviewReplyItem = {
    text: text ?? current?.text ?? "",
    tone: current?.tone ?? null,
    model: current?.model ?? null,
    generatedAt: current?.generatedAt ?? null,
    updatedAt: now,
    post: current?.post ?? null,
    repliedAt:
      body.replied === undefined
        ? (current?.repliedAt ?? null)
        : body.replied
          ? now
          : null,
  };
  const removed = body.replied === false && next.text === "";
  replies.set(keyOf(appId, review.id), removed ? null : next);
  return next;
}

export function markReplies(
  appId: string,
  store: Store,
  list: ReviewList,
  { reviewIds, replied }: ReviewReplyBulkMarkRequest,
): ReviewReplyBulkMarkResult {
  const { min, max } = QUERY_BOUNDS.reviewBulkIds;
  if (reviewIds.length < min || reviewIds.length > max) {
    throw new ReplyRefusal(
      `reviewIds must contain between ${min} and ${max} elements`,
    );
  }
  const reviews = [...new Set(reviewIds)].map((reviewId) => {
    const review = findReview(appId, list, reviewId);
    if (!review) throw new ReplyRefusal(`Review ${reviewId} not found`, 404);
    return review;
  });
  const changing = reviews.filter(
    (review) =>
      !review.repliedAt && Boolean(review.reply?.repliedAt) !== replied,
  );
  for (const review of changing) patchReply(appId, store, review, { replied });
  return { changed: changing.map(({ id }) => id) };
}

function refuseStoreChange(
  appId: string,
  review: ReviewItem,
  outcome: string,
): void {
  const known = review.replyText ?? null;
  const live = storeReplyAfter(outcome, known);
  if (live === undefined || live === known) return;
  const key = keyOf(appId, review.id);
  storeSides.set(key, {
    repliedAt: live === null ? null : new Date().toISOString(),
    replyText: live,
  });
  if (review.reply) replies.set(key, { ...review.reply, post: null });
  throw new ReplyRefusal(STORE_REPLY_REFUSAL, 409, {
    storeReply: {
      code: STORE_REPLY_CHANGED,
      text: live,
      review: withReply(appId, review),
    },
  });
}

function refuseUnseen(
  review: ReviewItem,
  { shownText, shownStoreReply }: ReviewReplyPostRequest,
): void {
  const kept = review.reply?.text.trim() ?? "";
  const known = review.replyText ?? null;
  if (shownText !== undefined && shownText !== kept) {
    throw new ReplyRefusal("The saved reply changed.", 409, {
      keptReply: { code: KEPT_REPLY_CHANGED, text: kept || null, review },
    });
  }
  if (
    shownStoreReply !== undefined &&
    known !== shownStoreReply &&
    known !== kept
  ) {
    throw new ReplyRefusal(STORE_REPLY_REFUSAL, 409, {
      storeReply: { code: STORE_REPLY_CHANGED, text: known, review },
    });
  }
}

export function postReply(
  appId: string,
  store: Store,
  review: ReviewItem,
  {
    outcome,
    ...request
  }: ReviewReplyPostRequest & { outcome: string | undefined },
): ReviewReplyPostResult {
  const refused = outcome ? POST_FAILURES.get(outcome) : undefined;
  if (refused) throw new ReplyRefusal(refused.message, refused.status);
  refuseUnseen(review, request);
  if (outcome && request.onlyIfUnchanged)
    refuseStoreChange(appId, review, outcome);
  const text = review.reply?.text.trim();
  if (!review.reply || !text) {
    throw new ReplyRefusal("Save a reply before posting it.");
  }
  const now = new Date().toISOString();
  const key = keyOf(appId, review.id);
  replies.set(key, {
    ...review.reply,
    repliedAt: now,
    post: {
      postedAt: now,
      postedText: text,
      state: store === "APP_STORE" ? "pending" : "published",
      storeResponseId: store === "APP_STORE" ? "response-1" : null,
      postedBy: REPLY_POSTER,
    },
  });
  storeSides.set(key, { repliedAt: now, replyText: text });
  return { review: withReply(appId, review) };
}

export function withdrawReply(
  appId: string,
  store: Store,
  review: ReviewItem,
): ReviewReplyPostResult {
  if (store === "GOOGLE_PLAY") throw new ReplyRefusal(PLAY_NO_WITHDRAW, 409);
  if (!review.reply?.post) {
    throw new ReplyRefusal("This reply has not been posted to the store.", 404);
  }
  const key = keyOf(appId, review.id);
  replies.set(key, { ...review.reply, repliedAt: null, post: null });
  storeSides.set(key, { repliedAt: null, replyText: null });
  return { review: withReply(appId, review) };
}

export function discardReply(appId: string, reviewId: string): void {
  replies.set(keyOf(appId, reviewId), null);
}

export function draftReply(
  appId: string,
  review: ReviewItem,
  body: ReviewReplyDraftRequest,
  draft: { text: string; language: string },
  options: { model: string; truncated: boolean },
): ReviewReplyDraftResult {
  const now = new Date().toISOString();
  const text = options.truncated
    ? draft.text.split(/(?<=[.!?])\s/)[0]
    : draft.text;
  const reply: ReviewReplyItem = {
    text,
    tone: body.tone ?? "neutral",
    model: options.model,
    generatedAt: now,
    updatedAt: now,
    repliedAt: review.reply?.repliedAt ?? null,
  };
  replies.set(keyOf(appId, review.id), reply);
  return { reply, language: draft.language, truncated: options.truncated };
}

export function translateReviewIn(
  appId: string,
  review: ReviewItem,
  language: string,
  translated: { title: string | null; text: string },
): ReviewTranslation {
  const translation: ReviewTranslation = {
    language,
    sourceLanguage: review.language ?? UNKNOWN_LANGUAGE,
    ...translated,
    translatedAt: new Date().toISOString(),
  };
  translations.set(keyOf(appId, review.id), translation);
  return translation;
}

export function guidelinesOf(appId: string): string {
  return guidelines.get(appId) ?? "";
}

export function setGuidelines(appId: string, text: string): string {
  if (countMaxLengthChars(text) > REVIEW_REPLY_GUIDELINES_MAX) {
    throw new ReplyRefusal(
      `guidelines must be shorter than or equal to ${REVIEW_REPLY_GUIDELINES_MAX} characters`,
    );
  }
  const trimmed = text.trim();
  guidelines.set(appId, trimmed);
  return trimmed;
}

export function resetReviewReplies(appId: string): void {
  for (const key of replies.keys()) {
    if (key.startsWith(`${appId}:`)) replies.delete(key);
  }
  for (const map of [translations, storeSides]) {
    for (const key of map.keys()) {
      if (key.startsWith(`${appId}:`)) map.delete(key);
    }
  }
  guidelines.delete(appId);
}
