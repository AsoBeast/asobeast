"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { settledReads } from "@/lib/settled-reads";

const NO_READS: readonly QueryKey[] = [];

export function PrintReportButton({
  waitsFor = NO_READS,
}: {
  waitsFor?: readonly QueryKey[];
}) {
  const client = useQueryClient();
  const reads = useMemo(
    () => settledReads(client, waitsFor),
    [client, waitsFor],
  );
  const ready = useSyncExternalStore(
    reads.subscribe,
    reads.read,
    () => waitsFor.length === 0,
  );

  return (
    <Button
      variant="outline"
      size="sm"
      className="print:hidden"
      aria-disabled={!ready || undefined}
      onClick={() => {
        if (ready) window.print();
      }}
    >
      <Printer />
      <span>Print report</span>
      {ready ? null : <span className="sr-only">, loading the report</span>}
    </Button>
  );
}
