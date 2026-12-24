import { describe, expect, it } from "vitest";
import {
  type ApiErrorEnvelope,
  KEPT_REPLY_CHANGED,
  type KeptReplyChangedDetail,
  STORE_REPLY_CHANGED,
  type StoreReplyChangedDetail,
} from "@asobeast/shared";
import { ApiError } from "@/lib/api";
import { changedReplyWords, replyChange } from "./store-reply-change";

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

const KEPT: KeptReplyChangedDetail = {
  ...DETAIL,
  code: KEPT_REPLY_CHANGED,
  text: "Another draft",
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

describe("replyChange", () => {
  it("answers the reply a post ran into", () => {
    expect(replyChange(refused({ storeReply: DETAIL }))).toBe(DETAIL);
    expect(replyChange(refused({ keptReply: KEPT }))).toBe(KEPT);
  });

  it.each([
    ["a 409 without a reply", refused({})],
    ["another status", refused({ statusCode: 502, error: "Bad Gateway" })],
    ["an error of the network", new Error("offline")],
    ["nothing", undefined],
  ])("answers null for %s", (_, error) => {
    expect(replyChange(error)).toBeNull();
  });
});

describe("changedReplyWords", () => {
  it.each([
    [
      "APP_STORE",
      "Nothing was posted. Somebody answered on the App Store, and this page did not show it yet.",
    ],
    [
      "GOOGLE_PLAY",
      "Nothing was posted. Somebody answered on Google Play, and this page did not show it yet.",
    ],
  ] as const)("words a newer reply on %s", (store, description) => {
    expect(changedReplyWords(store, { ...DETAIL, text: "Theirs" })).toEqual({
      title: "This review has a newer reply",
      description,
      keep: "Keep it",
      replace: "Replace it",
    });
  });

  it.each([
    [
      "APP_STORE",
      "Nothing was posted. The reply this page showed is no longer on the App Store.",
    ],
    [
      "GOOGLE_PLAY",
      "Nothing was posted. The reply this page showed is no longer on Google Play.",
    ],
  ] as const)("words a removed reply on %s", (store, description) => {
    expect(changedReplyWords(store, { ...DETAIL, text: null })).toEqual({
      title: "The reply was removed",
      description,
      keep: "Do not post",
      replace: "Post it",
    });
  });

  it("words a saved reply that was changed or discarded elsewhere", () => {
    expect(changedReplyWords("APP_STORE", KEPT)).toEqual({
      title: "The saved reply was changed",
      description:
        "Nothing was posted. A teammate or another tab saved a different text for this review.",
      keep: "Use the saved text",
      replace: "Post mine",
    });
    expect(changedReplyWords("APP_STORE", { ...KEPT, text: null })).toEqual({
      title: "The saved reply was discarded",
      description:
        "Nothing was posted. A teammate or another tab discarded the reply kept for this review.",
      keep: "Do not post",
      replace: "Post mine",
    });
  });

  it("words the same change under a save", () => {
    expect(changedReplyWords("APP_STORE", KEPT, false)).toMatchObject({
      description:
        "Nothing was saved. A teammate or another tab saved a different text for this review.",
      keep: "Use the saved text",
      replace: "Save mine",
    });
    expect(
      changedReplyWords("APP_STORE", { ...KEPT, text: null }, false),
    ).toMatchObject({ keep: "Keep editing", replace: "Save mine" });
  });
});
