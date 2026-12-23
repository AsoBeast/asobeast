"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  replyVariablesIn,
  type ReviewItem,
  type ReviewReplyPatchRequest,
  type Store,
} from "@asobeast/shared";
import { useSharedFlight } from "@/lib/single-flight";
import { measureReply } from "./reply-text";
import { consoleLabel } from "./store-console";
import { composerActions } from "./store-reply-access";
import { isKeptChange } from "./store-reply-change";
import { useReplyDraft } from "./use-reply-draft";
import { useReviewReply } from "./use-review-reply";
import { useStorePosting } from "./use-store-posting";
import { useStoreReplyAccess } from "./use-store-reply-access";

function useReplyText(saved: string, saveQueued: boolean) {
  const [typed, setTyped] = useState<string | null>(null);
  const [baseline, setBaseline] = useState(saved);
  if (saved !== baseline) {
    setBaseline(saved);
    if (typed === saved && !saveQueued) setTyped(null);
  }
  const setText = (text: string) =>
    setTyped(text === saved && !saveQueued ? null : text);
  const holdText = (text: string) => setTyped((current) => current ?? text);
  const showSaved = () => setTyped(null);
  return { text: typed ?? saved, setText, holdText, showSaved };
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
  const {
    save,
    saveQueued,
    mark,
    discard: remove,
    post,
    withdraw,
    pending,
  } = useReviewReply(appId, review);
  const { text, setText, holdText, showSaved } = useReplyText(
    saved,
    saveQueued,
  );
  const draft = useReplyDraft(appId, review, setText);
  const access = useStoreReplyAccess(store);
  const busy = pending || draft.drafting;
  const markOnce = useSharedFlight(mark);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const measure = measureReply(text, store);
  const { trimmed, over } = measure;
  const marked = Boolean(review.reply?.repliedAt);
  const posted = Boolean(review.reply?.post);
  const actions = composerActions(access, store, review.reply, trimmed);
  const unfilled = replyVariablesIn(text);
  const held = over || unfilled.length > 0;
  const unusable = held || trimmed === "" || draft.drafting;

  const unsaved = trimmed !== "" && (trimmed !== saved || saveQueued);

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

  const { change, close, keep, publish, retract } = useStorePosting({
    store,
    review,
    text: trimmed,
    holdText,
    showSaved,
    saveIfChanged,
    post,
    withdraw,
  });

  const replace = () => {
    if (!unusable) publish();
  };

  const saveOnLeave = () => {
    if (change && isKeptChange(change)) return;
    void saveIfChanged().catch(() => null);
  };

  const toggleMark = () => {
    if (busy) return;
    if (marked && held) textRef.current?.focus();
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
    unfilled,
    held,
    unusable,
    busy,
    pending,
    marked,
    posted,
    saveIfChanged,
    saveOnLeave,
    copy,
    toggleMark,
    discard,
    changedReply: {
      change,
      onClose: close,
      onKeep: keep,
      onReplace: replace,
    },
    publish,
    retract,
  };
}
