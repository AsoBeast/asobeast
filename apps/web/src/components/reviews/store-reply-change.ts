import type { Store, StoreReplyChangedDetail } from "@asobeast/shared";
import { ApiError } from "@/lib/api";

const ON_STORE: Record<Store, string> = {
  APP_STORE: "on the App Store",
  GOOGLE_PLAY: "on Google Play",
};

export interface ChangedReplyWords {
  title: string;
  description: string;
  keep: string;
  replace: string;
}

export const storeReplyChange = (
  error: unknown,
): StoreReplyChangedDetail | null =>
  error instanceof ApiError ? (error.envelope.storeReply ?? null) : null;

export function changedReplyWords(
  store: Store,
  { text }: Pick<StoreReplyChangedDetail, "text">,
): ChangedReplyWords {
  if (text === null) {
    return {
      title: "The reply was removed",
      description: `Nothing was posted. The reply AsoBeast knew is no longer ${ON_STORE[store]}.`,
      keep: "Do not post",
      replace: "Post it",
    };
  }
  return {
    title: "This review has a newer reply",
    description: `Nothing was posted. Somebody answered ${ON_STORE[store]} after AsoBeast last read this review.`,
    keep: "Keep it",
    replace: "Replace it",
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const PLAY_CHECK_DAYS = 7;

export const mayMissNewerReply = (
  store: Store,
  reviewedAt: string | null | undefined,
  now: number,
): boolean =>
  store === "GOOGLE_PLAY" &&
  (!reviewedAt || now - Date.parse(reviewedAt) >= PLAY_CHECK_DAYS * DAY_MS);
