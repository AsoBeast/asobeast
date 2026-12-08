"use client";

import { useEffect, useRef } from "react";
import { useQueryStates } from "nuqs";
import type { Store } from "@asobeast/shared";
import {
  appendListingDraftField,
  draftAdditionOf,
  type ListingDraftValues,
} from "@/lib/listing-draft";
import { draftAddParser, draftFieldParser } from "@/lib/search-params";
import { revealDraftField } from "./draft-field-reveal";

export function useDraftAddition(
  appId: string,
  scope: string,
  store: Store,
  live: ListingDraftValues,
): void {
  const [{ draftField, draftAdd }, setQuery] = useQueryStates({
    draftField: draftFieldParser,
    draftAdd: draftAddParser,
  });
  const applied = useRef<string | null>(null);

  useEffect(() => {
    if (draftField === null && draftAdd === null) {
      applied.current = null;
      return;
    }
    const request = JSON.stringify([scope, draftField, draftAdd]);
    if (applied.current === request) return;
    applied.current = request;
    const addition = draftAdditionOf(store, draftField, draftAdd);
    if (addition) {
      appendListingDraftField(appId, scope, addition, live);
      if (addition.field === "description") revealDraftField("description");
    }
    void setQuery({ draftField: null, draftAdd: null }, { history: "replace" });
  }, [appId, scope, store, live, draftField, draftAdd, setQuery]);
}
