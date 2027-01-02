"use client";

import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { focusIsLost } from "@/lib/focus-handoff";

const ROW_HEIGHT = 45;
const OVERSCAN = 12;
const VIRTUALIZE_ABOVE = 50;

export function useVirtualRows<Row>({
  rows,
  scrollRef,
  resetKey,
}: {
  rows: readonly Row[];
  scrollRef: RefObject<HTMLDivElement | null>;
  resetKey?: string;
}) {
  const virtualize = rows.length > VIRTUALIZE_ABOVE;

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN,
    enabled: virtualize,
  });

  const lastResetKey = useRef(resetKey);
  const focusedRow = useRef<Element | null>(null);

  useEffect(() => {
    if (!virtualize) {
      focusedRow.current = null;
      return;
    }
    const box = scrollRef.current;
    if (!box) return;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const row = target.closest("tr[data-index]");
      focusedRow.current = row && box.contains(row) ? row : null;
    };
    const onFocusOut = (event: FocusEvent) => {
      const row = focusedRow.current;
      if (!row) return;
      const next = event.relatedTarget;
      if (next instanceof Node && next.isConnected && !row.contains(next)) {
        focusedRow.current = null;
      }
    };
    box.addEventListener("focusin", onFocusIn);
    box.addEventListener("focusout", onFocusOut);
    return () => {
      focusedRow.current = null;
      box.removeEventListener("focusin", onFocusIn);
      box.removeEventListener("focusout", onFocusOut);
    };
  }, [virtualize, scrollRef]);

  useLayoutEffect(() => {
    if (!virtualize) {
      focusedRow.current = null;
      return;
    }
    const row = focusedRow.current;
    if (!row || row.isConnected) return;
    focusedRow.current = null;
    if (focusIsLost(document)) {
      scrollRef.current?.focus({ preventScroll: true });
    }
  });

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
