"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  replyVariablesIn,
  type ReviewItem,
  type ReviewReplyPatchRequest,
  type Store,
} from "@asobeast/shared";
import { storeLabel } from "@/lib/format";
import { useSharedFlight } from "@/lib/single-flight";
import {
  forgetUnsavedReply,
  keepUnsavedReply,
  pendingReplySave,
} from "@/lib/unsaved-replies";
import { useEarlyText } from "@/lib/use-early-text";
import { measureReply } from "./reply-text";
import { consoleLabel } from "./store-console";
import { composerActions } from "./store-reply-access";
import { isKeptChange } from "./store-reply-change";
import { useReplyConflict } from "./use-reply-conflict";
import { useReplyDraft } from "./use-reply-draft";
import { useReplyText } from "./use-reply-text";
import { useReviewReply } from "./use-review-reply";
import { useStorePosting } from "./use-store-posting";
import { useStoreReplyAccess } from "./use-store-reply-access";

const tooLongToSave = (store: Store): string =>
  `The reply is too long for ${storeLabel(store)}, so it was not saved. Open it again to shorten it.`;

const markBody = (
  marked: boolean,
  unsaved: boolean,
  trimmed: string,
  shownText: string,
): ReviewReplyPatchRequest =>
  marked
    ? { replied: false }
    : { ...(unsaved ? { text: trimmed } : {}), replied: true, shownText };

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
  const replyText = useReplyText(review.id, saved, saveQueued);
  const { typed, text, base, setText, startFrom } = replyText;
  const { conflict, raise, close, keep } = useReplyConflict(
    review.id,
    replyText,
  );
  const draft = useReplyDraft(appId, review, setText);
  const access = useStoreReplyAccess(store);
  const busy = pending || draft.drafting;
  const markOnce = useSharedFlight(mark);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useEarlyText(textRef, setText);
  const measure = measureReply(text, store);
  const { trimmed, over } = measure;
  const marked = Boolean(review.reply?.repliedAt);
  const posted = Boolean(review.reply?.post);
  const actions = composerActions(access, store, review.reply, trimmed);
  const unfilled = replyVariablesIn(text);
  const held = over || unfilled.length > 0;
  const unsavable = over || trimmed === "" || draft.drafting;
  const unusable = unsavable || unfilled.length > 0;

  const unsaved = trimmed !== "" && (trimmed !== saved || saveQueued);

  const storeReply = review.replyText ?? null;

  const saveFrom = async (from: string, atOnce = false) => {
    if (!unsaved || over || draft.drafting) return;
    await save(trimmed, from, atOnce);
    startFrom(trimmed);
  };

  const saveOrAsk = (from: string, atOnce = false) =>
    saveFrom(from, atOnce).catch((error: unknown) => {
      raise(error, { doing: "save", mine: trimmed, storeReply });
      throw error;
    });

  const keepSaving = (from: string) => void saveOrAsk(from).catch(() => null);

  const saveIfChanged = () => saveOrAsk(base);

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

  const { publish, retract } = useStorePosting({ store, post, withdraw });

  const send = (shownStoreReply: string | null, from: string) =>
    void saveFrom(from)
      .then(() => publish({ text: trimmed, storeReply: shownStoreReply }))
      .catch((error: unknown) =>
        raise(error, {
          doing: "post",
          mine: trimmed,
          storeReply: shownStoreReply,
        }),
      );

  const markFrom = (from: string) =>
    void markOnce(markBody(marked, unsaved, trimmed, from))
      .then(() => {
        if (unsaved && !marked) startFrom(trimmed);
      })
      .catch((error: unknown) =>
        raise(error, { doing: "mark", mine: trimmed, storeReply }),
      );

  const toggleMark = () => {
    if (busy) return;
    if (marked && held) textRef.current?.focus();
    markFrom(base);
  };

  const replace = () => {
    if (!conflict) return;
    const { change, doing } = conflict;
    if (doing === "save" ? unsavable : unusable) return;
    const kept = isKeptChange(change);
    const from = kept ? (change.text ?? "") : base;
    startFrom(from);
    if (doing === "mark") markFrom(from);
    else if (doing === "post")
      send(kept ? conflict.storeReply : change.text, from);
    else keepSaving(from);
  };

  const saveOnLeave = () => {
    if (!conflict) keepSaving(base);
  };

  const leave = useRef<(atOnce: boolean) => void>(() => {});
  useEffect(() => {
    leave.current = (atOnce) => {
      if (!typed || (!unsaved && !conflict)) {
        forgetUnsavedReply(review.id);
        return;
      }
      keepUnsavedReply(review.id, typed);
      if (conflict || draft.drafting) return;
      if (over) {
        toast.error(tooLongToSave(store));
        return;
      }
      void saveOrAsk(base, atOnce)
        .then(() => forgetUnsavedReply(review.id, typed.text))
        .catch(() => null);
    };
  });
  useEffect(() => {
    const leavePage = () => leave.current(true);
    window.addEventListener("pagehide", leavePage);
    return () => {
      window.removeEventListener("pagehide", leavePage);
      leave.current(false);
    };
  }, []);

  const continueFrom = useRef(startFrom);
  useEffect(() => {
    void pendingReplySave(review.id)?.saved.then(
      ({ text }) => continueFrom.current(text),
      () => null,
    );
  }, [review.id]);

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
      conflict,
      onClose: close,
      onKeep: keep,
      onEscape: conflict?.doing === "post" ? keep : close,
      onReplace: replace,
    },
    publish: () => send(storeReply, base),
    retract,
  };
}
