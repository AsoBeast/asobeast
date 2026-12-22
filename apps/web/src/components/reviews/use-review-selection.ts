"use client";

import { useState } from "react";

const NONE: ReadonlySet<string> = new Set();

export interface ReviewSelection {
  has: (id: string) => boolean;
  setMany: (ids: readonly string[], selected: boolean) => void;
}

export function useReviewSelection(viewKey: string): ReviewSelection {
  const [chosen, setChosen] = useState({ viewKey, ids: NONE });
  if (chosen.viewKey !== viewKey) setChosen({ viewKey, ids: NONE });

  return {
    has: (id) => chosen.ids.has(id),
    setMany: (ids, selected) =>
      setChosen((current) => {
        const next = new Set(current.ids);
        for (const id of ids) {
          if (selected) next.add(id);
          else next.delete(id);
        }
        return { ...current, ids: next };
      }),
  };
}
