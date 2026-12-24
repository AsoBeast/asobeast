"use client";

import { useState } from "react";
import { type TypedReply, unsavedReply } from "@/lib/unsaved-replies";

export function useReplyText(
  reviewId: string,
  saved: string,
  saveQueued: boolean,
) {
  const [typed, setTyped] = useState<TypedReply | null>(() =>
    unsavedReply(reviewId),
  );
  const [baseline, setBaseline] = useState(saved);
  if (saved !== baseline) {
    setBaseline(saved);
    if (typed?.text === saved && !saveQueued) setTyped(null);
  }

  return {
    typed,
    text: typed?.text ?? saved,
    base: typed?.base ?? saved,
    setText: (text: string) =>
      setTyped((current) =>
        text === saved && !saveQueued
          ? null
          : { text, base: current?.base ?? saved },
      ),
    holdText: (text: string) =>
      setTyped((current) => current ?? { text, base: text }),
    startFrom: (base: string) =>
      setTyped((current) => current && { ...current, base }),
    showSaved: () => setTyped(null),
  };
}

export type ReplyText = ReturnType<typeof useReplyText>;
