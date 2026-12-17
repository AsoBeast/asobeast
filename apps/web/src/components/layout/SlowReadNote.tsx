"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { PendingPill } from "@/components/layout/PendingPill";
import { slowReadNotes } from "@/lib/slow-reads";

const nothingYet = () => null;

export function SlowReadNote({ reads }: { reads: readonly QueryKey[] }) {
  const client = useQueryClient();
  const notes = useMemo(() => slowReadNotes(client, reads), [client, reads]);
  const note = useSyncExternalStore(notes.subscribe, notes.read, nothingYet);
  return <PendingPill text={note} />;
}
