import { describe, expect, it } from "vitest";
import {
  type ApiErrorEnvelope,
  STORE_REPLY_CHANGED,
  type StoreReplyChangedDetail,
} from "@asobeast/shared";
import { ApiError } from "@/lib/api";
import {
  changedReplyWords,
  mayMissNewerReply,
  storeReplyChange,
} from "./store-reply-change";

const DETAIL: StoreReplyChangedDetail = {
  code: STORE_REPLY_CHANGED,
  text: "A teammate answered",
  review: {
    id: "rev-1",
    reviewId: "store-1",
    userName: null,
    score: 1,
    title: null,
    text: "Slow",
    version: null,
    reviewedAt: null,
  },
};

const refused = (overrides: Partial<ApiErrorEnvelope>) =>
  new ApiError({
    statusCode: 409,
    error: "Conflict",
    message: "Nothing was posted.",
    path: "/apps/app-1/reviews/rev-1/reply/post",
    timestamp: "2026-10-01T00:00:00.000Z",
    ...overrides,
  });

describe("storeReplyChange", () => {
  it("answers the reply a post ran into", () => {
    expect(storeReplyChange(refused({ storeReply: DETAIL }))).toBe(DETAIL);
  });

  it.each([
    ["a 409 without a store reply", refused({})],
    ["another status", refused({ statusCode: 502, error: "Bad Gateway" })],
    ["an error of the network", new Error("offline")],
    ["nothing", undefined],
  ])("answers null for %s", (_, error) => {
    expect(storeReplyChange(error)).toBeNull();
  });
});

describe("changedReplyWords", () => {
  it.each([
    [
      "APP_STORE",
      "Nothing was posted. Somebody answered on the App Store after AsoBeast last read this review.",
    ],
    [
      "GOOGLE_PLAY",
      "Nothing was posted. Somebody answered on Google Play after AsoBeast last read this review.",
    ],
  ] as const)("words a newer reply on %s", (store, description) => {
    expect(changedReplyWords(store, { text: "Theirs" })).toEqual({
      title: "This review has a newer reply",
      description,
      keep: "Keep it",
      replace: "Replace it",
    });
  });

  it.each([
    [
      "APP_STORE",
      "Nothing was posted. The reply AsoBeast knew is no longer on the App Store.",
    ],
    [
      "GOOGLE_PLAY",
      "Nothing was posted. The reply AsoBeast knew is no longer on Google Play.",
    ],
  ] as const)("words a removed reply on %s", (store, description) => {
    expect(changedReplyWords(store, { text: null })).toEqual({
      title: "The reply was removed",
      description,
      keep: "Do not post",
      replace: "Post it",
    });
  });
});

describe("mayMissNewerReply", () => {
  const NOW = Date.parse("2026-10-08T12:00:00.000Z");

  it.each([
    ["GOOGLE_PLAY", "2026-10-01T12:00:00.000Z", true],
    ["GOOGLE_PLAY", "2026-10-01T12:00:00.001Z", false],
    ["GOOGLE_PLAY", null, true],
    ["GOOGLE_PLAY", undefined, true],
    ["APP_STORE", "2025-10-01T12:00:00.000Z", false],
    ["APP_STORE", null, false],
  ] as const)("%s written at %s: %s", (store, reviewedAt, expected) => {
    expect(mayMissNewerReply(store, reviewedAt, NOW)).toBe(expected);
  });
});
