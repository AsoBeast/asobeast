"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

const ROW_HEIGHT = 45;
const OVERSCAN = 12;

/** Rows above this count draw only the window near the visible part. */
export const WINDOW_ABOVE = 50;

export interface WindowedRow<T> {
  index: number;
  row: T;
}

export interface RowWindow<T> {
  scrollRef: RefObject<HTMLDivElement | null>;
  windowed: boolean;
  measureElement?: (node: Element | null) => void;
  before: number;
  after: number;
  visible: readonly WindowedRow<T>[];
}

/**
 * Draws only the rows near the visible part of a table that is taller than its
 * scroll box, and pads the rest with spacer rows so the scrollbar keeps the
 * full height. Tables at or below {@link WINDOW_ABOVE} rows draw every row.
 *
 * Changing `resetKey` (a search, a filter, a sort) scrolls back to the first
 * row, so the window never starts in the middle of a new list.
 */
export function useRowWindow<T>(
  rows: readonly T[],
  resetKey?: string,
): RowWindow<T> {
  const scrollRef = useRef<HTMLDivElement>(null);
  const windowed = rows.length > WINDOW_ABOVE;
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    enabled: windowed,
  });

  useEffect(() => {
    const node = scrollRef.current;
    if (node !== null) node.scrollTop = 0;
  }, [resetKey]);

  const items = windowed ? virtualizer.getVirtualItems() : [];
  const first = items[0];
  const last = items[items.length - 1];
  return {
    scrollRef,
    windowed,
    measureElement: windowed ? virtualizer.measureElement : undefined,
    before: first === undefined ? 0 : first.start,
    after: last === undefined ? 0 : virtualizer.getTotalSize() - last.end,
    visible: windowed
      ? items.map((item) => ({ index: item.index, row: rows[item.index] }))
      : rows.map((row, index) => ({ index, row })),
  };
}
