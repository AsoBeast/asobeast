"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { restoreEarlyText } from "./early-text";

export function useEarlyText(
  field: RefObject<HTMLTextAreaElement | null>,
  setText: (text: string) => void,
): void {
  const continueTyping = useRef(setText);
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const typed = restoreEarlyText(field.current);
    if (typed !== null) continueTyping.current(typed);
  }, [field]);
}
