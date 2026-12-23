import {
  KEPT_REPLY_CHANGED,
  type KeptReplyChangedDetail,
  type Store,
  type StoreReplyChangedDetail,
} from "@asobeast/shared";
import { ApiError } from "@/lib/api";

const ON_STORE: Record<Store, string> = {
  APP_STORE: "on the App Store",
  GOOGLE_PLAY: "on Google Play",
};

export type ReplyChange = StoreReplyChangedDetail | KeptReplyChangedDetail;

export interface ChangedReplyWords {
  title: string;
  description: string;
  keep: string;
  replace: string;
}

export const replyChange = (error: unknown): ReplyChange | null =>
  error instanceof ApiError
    ? (error.envelope.storeReply ?? error.envelope.keptReply ?? null)
    : null;

export const isKeptChange = (
  change: ReplyChange,
): change is KeptReplyChangedDetail => change.code === KEPT_REPLY_CHANGED;

const keptReplyWords = (
  text: string | null,
  posting: boolean,
): ChangedReplyWords => {
  const undone = posting ? "Nothing was posted." : "Nothing was saved.";
  const replace = posting ? "Post mine" : "Save mine";
  return text === null
    ? {
        title: "The saved reply was discarded",
        description: `${undone} A teammate or another tab discarded the reply kept for this review.`,
        keep: posting ? "Do not post" : "Keep editing",
        replace,
      }
    : {
        title: "The saved reply was changed",
        description: `${undone} A teammate or another tab saved a different text for this review.`,
        keep: "Use the saved text",
        replace,
      };
};

export function changedReplyWords(
  store: Store,
  change: ReplyChange,
  posting = true,
): ChangedReplyWords {
  if (isKeptChange(change)) return keptReplyWords(change.text, posting);
  if (change.text === null) {
    return {
      title: "The reply was removed",
      description: `Nothing was posted. The reply this page showed is no longer ${ON_STORE[store]}.`,
      keep: "Do not post",
      replace: "Post it",
    };
  }
  return {
    title: "This review has a newer reply",
    description: `Nothing was posted. Somebody answered ${ON_STORE[store]}, and this page did not show it yet.`,
    keep: "Keep it",
    replace: "Replace it",
  };
}
