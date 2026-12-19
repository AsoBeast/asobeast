import { describe, expect, it } from "vitest";
import type {
  ReviewItem,
  ReviewReplyItem,
  WorkspaceReviewItem,
  WorkspaceReviewList,
} from "@asobeast/shared";
import {
  queuedReviews,
  withQueuedReview,
  type ReviewQueuePages,
} from "./review-queue-cache";

const ISO = "2026-12-01T00:00:00.000Z";
const APP = {
  id: "app-1",
  name: "Nimbus",
  iconUrl: null,
  store: "APP_STORE",
  storeAppId: "1",
  country: "us",
} as const;
const DRAFT: ReviewReplyItem = {
  text: "Thanks",
  tone: null,
  model: null,
  generatedAt: null,
  updatedAt: ISO,
  repliedAt: null,
};
const COUNTS = { needsReply: 4, drafted: 1, replied: 2, updated: 0 };

const review = (id: string, over: Partial<ReviewItem> = {}): ReviewItem => ({
  id,
  reviewId: `store-${id}`,
  userName: null,
  score: 1,
  title: null,
  text: "Broken",
  version: null,
  reviewedAt: ISO,
  repliedAt: null,
  replyText: null,
  reply: null,
  ...over,
});

const queued = (id: string): WorkspaceReviewItem => ({
  ...review(id),
  app: APP,
});

const page = (...ids: string[]): WorkspaceReviewList => ({
  reviews: ids.map(queued),
  nextCursor: null,
  counts: COUNTS,
});

const pages = (...lists: WorkspaceReviewList[]): ReviewQueuePages => ({
  pages: lists,
  pageParams: lists.map(() => undefined),
});

describe("withQueuedReview", () => {
  it("keeps the app of a replaced row", () => {
    const next = withQueuedReview(
      pages(page("rev-1", "rev-2")),
      review("rev-1", { reply: DRAFT }),
    );

    expect(next.pages[0].reviews[0]).toEqual({
      ...queued("rev-1"),
      reply: DRAFT,
    });
    expect(next.pages[0].reviews[1]).toEqual(queued("rev-2"));
  });

  it("moves one from waiting to drafted on every page", () => {
    const next = withQueuedReview(
      pages(page("rev-1"), page("rev-2")),
      review("rev-2", { reply: DRAFT }),
    );

    expect(next.pages.map((each) => each.counts)).toEqual([
      { needsReply: 3, drafted: 2, replied: 2, updated: 0 },
      { needsReply: 3, drafted: 2, replied: 2, updated: 0 },
    ]);
  });

  it("moves nothing when the state did not change", () => {
    const next = withQueuedReview(
      pages(page("rev-1")),
      review("rev-1", { text: "Still broken" }),
    );

    expect(next.pages[0].counts).toEqual(COUNTS);
    expect(next.pages[0].reviews[0].text).toBe("Still broken");
  });

  it("leaves pages without the review as they are", () => {
    const before = pages(page("rev-1"));

    expect(withQueuedReview(before, review("rev-9", { reply: DRAFT }))).toBe(
      before,
    );
  });
});

describe("queuedReviews", () => {
  it("lists a review once when two pages hold it", () => {
    const rows = queuedReviews(
      pages(page("rev-1", "rev-2"), page("rev-2", "rev-3")),
    );

    expect(rows.map((row) => row.id)).toEqual(["rev-1", "rev-2", "rev-3"]);
  });
});
