"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

const ROW_HEIGHT = 45;
const OVERSCAN = 12;
const VIRTUALIZE_ABOVE = 50;

export function useVirtualRows<Row>({
  rows,
  scrollRef,
  initialHeight = 0,
  resetKey,
}: {
  rows: readonly Row[];
  scrollRef: RefObject<HTMLDivElement | null>;
  initialHeight?: number;
  resetKey?: string;
}) {
  const virtualize = rows.length > VIRTUALIZE_ABOVE;

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    enabled: virtualize,
    initialRect: { width: 0, height: initialHeight },
  });

  const lastResetKey = useRef(resetKey);

  useLayoutEffect(() => {
    if (lastResetKey.current === resetKey) return;
    lastResetKey.current = resetKey;
    virtualizer.scrollToOffset(0);
  }, [resetKey, virtualizer]);

  const items = virtualizer.getVirtualItems();
  const before = virtualize && items.length > 0 ? items[0].start : 0;
  const after =
    virtualize && items.length > 0
      ? virtualizer.getTotalSize() - items[items.length - 1].end
      : 0;
  const visible = virtualize
    ? items.map((item) => ({ index: item.index, row: rows[item.index] }))
    : rows.map((row, index) => ({ index, row }));

  return {
    virtualize,
    visible,
    before,
    after,
    measureElement: virtualize ? virtualizer.measureElement : undefined,
  };
}

export function VirtualRowSpacer({
  height,
  columnCount,
}: {
  height: number;
  columnCount: number;
}) {
  if (height <= 0) return null;
  return (
    <tr aria-hidden>
      <td colSpan={columnCount} style={{ height }} />
    </tr>
  );
}
