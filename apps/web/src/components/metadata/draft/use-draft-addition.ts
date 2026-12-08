"use client";

import { useEffect, useRef } from "react";
import { useQueryStates } from "nuqs";
import {
  appendListingDraftField,
  draftAdditionOf,
  scopeKey,
  type DraftScope,
  type ListingDraftValues,
} from "@/lib/listing-draft";
import { draftAddParser, draftFieldParser } from "@/lib/search-params";
import { revealDraftField } from "./draft-field-reveal";
import type { DraftKeywordField } from "./use-draft-keyword-field";

export function useDraftAddition(
  appId: string,
  draftScope: DraftScope,
  live: ListingDraftValues,
  { managed, settled }: Pick<DraftKeywordField, "managed" | "settled">,
): void {
  const scope = scopeKey(draftScope);
  const store = draftScope.store;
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
    const addition = draftAdditionOf(store, draftField, draftAdd);
    const toKeywordField = addition?.field === "keywordField";
    if (toKeywordField && !settled) return;
    const request = JSON.stringify([scope, draftField, draftAdd]);
    if (applied.current === request) return;
    applied.current = request;
    if (addition && !(toKeywordField && managed)) {
      appendListingDraftField(appId, scope, addition, live);
      if (addition.field === "description") revealDraftField("description");
    }
    void setQuery({ draftField: null, draftAdd: null }, { history: "replace" });
  }, [
    appId,
    scope,
    store,
    live,
    managed,
    settled,
    draftField,
    draftAdd,
    setQuery,
  ]);
}
