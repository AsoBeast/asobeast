"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PendingPill } from "@/components/layout/PendingPill";
import { actionKeys, appKeys } from "@/lib/queries";
import { slowReadNotes } from "@/lib/slow-reads";

const nothingYet = () => null;

export function SlowReadNote({ id }: { id: string }) {
  const client = useQueryClient();
  const notes = useMemo(
    () =>
      slowReadNotes(client, [appKeys.detail(id), ...actionKeys.readsOfApp(id)]),
    [client, id],
  );
  const note = useSyncExternalStore(notes.subscribe, notes.read, nothingYet);
  return <PendingPill text={note} />;
}
