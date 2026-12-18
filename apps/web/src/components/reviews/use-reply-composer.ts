"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import type {
  ReviewItem,
  ReviewReplyPatchRequest,
  Store,
} from "@asobeast/shared";
import { useSharedFlight } from "@/lib/single-flight";
import { measureReply } from "./reply-text";
import { consoleLabel } from "./store-console";
import { composerActions } from "./store-reply-access";
import { useReplyDraft } from "./use-reply-draft";
import { useReviewReply } from "./use-review-reply";
import { useStorePosting } from "./use-store-posting";
import { useStoreReplyAccess } from "./use-store-reply-access";

function useReplyText(saved: string) {
  const [text, setText] = useState(saved);
  const [baseline, setBaseline] = useState(saved);
  if (saved !== baseline) {
    setBaseline(saved);
    if (text === baseline) setText(saved);
  }
  return [text, setText] as const;
}

const markBody = (
  marked: boolean,
  unsaved: boolean,
  trimmed: string,
): ReviewReplyPatchRequest =>
  marked
    ? { replied: false }
    : { ...(unsaved ? { text: trimmed } : {}), replied: true };

export function useReplyComposer({
  appId,
  review,
  store,
}: {
  appId: string;
  review: ReviewItem;
  store: Store;
}) {
  const saved = review.reply?.text ?? "";
  const [text, setText] = useReplyText(saved);
  const {
    save,
    mark,
    discard: remove,
    post,
    withdraw,
    pending,
  } = useReviewReply(appId, review);
  const draft = useReplyDraft(appId, review, setText);
  const access = useStoreReplyAccess(store);
  const busy = pending || draft.drafting;
  const markOnce = useSharedFlight(mark);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const measure = measureReply(text, store);
  const { trimmed, over } = measure;
  const unsaved = trimmed !== "" && trimmed !== saved;
  const marked = Boolean(review.reply?.repliedAt);
  const posted = Boolean(review.reply?.post);
  const actions = composerActions(access, store, review.reply, trimmed);
  const unusable = over || trimmed === "" || draft.drafting;

  const saveIfChanged = () =>
    unsaved && !over && !draft.drafting ? save(trimmed) : Promise.resolve(null);

  const copy = async () => {
    const copied = navigator.clipboard
      ? navigator.clipboard.writeText(trimmed)
      : Promise.reject(new Error("clipboard unavailable"));
    void saveIfChanged().catch(() => null);
    try {
      await copied;
      toast.success(`Reply copied. Paste it in ${consoleLabel(store)}.`);
    } catch {
      toast.error("Couldn't copy — select and copy it manually");
    }
  };

  const { publish, retract } = useStorePosting({
    store,
    saveIfChanged,
    post,
    withdraw,
  });

  const toggleMark = () => {
    if (busy) return;
    void markOnce(markBody(marked, unsaved, trimmed)).catch(() => null);
  };

  const discard = () =>
    void remove()
      .then(() => setText(""))
      .catch(() => null);

  return {
    text,
    setText,
    saved,
    textRef,
    measure,
    draft,
    access,
    actions,
    unsaved,
    unusable,
    busy,
    pending,
    marked,
    posted,
    saveIfChanged,
    copy,
    toggleMark,
    discard,
    publish,
    retract,
  };
}
