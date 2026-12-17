import { countChars, type KeywordFieldSuggestion } from "@asobeast/shared";
import {
  keywordFieldAddition,
  proposedKeywordField,
} from "./keyword-field-addition";

export type StoredKeywordField = readonly string[] | "unknown" | "unlisted";

export type SuggestedKeywordField =
  | { state: "covered" | "unknown" | "unlisted" | "unsaved" | "full" }
  | {
      state: "ready";
      value: string;
      charactersUsed: number;
      added: string[];
      leftOut: number;
    };

export function suggestedKeywordField(
  stored: StoredKeywordField,
  { addedTerms }: KeywordFieldSuggestion,
): SuggestedKeywordField {
  if (addedTerms.length === 0) return { state: "covered" };
  if (typeof stored === "string") return { state: stored };
  if (stored.length === 0) return { state: "unsaved" };
  const { added, leftOut } = keywordFieldAddition(stored, addedTerms);
  if (added.length === 0) return { state: leftOut > 0 ? "full" : "covered" };
  const value = proposedKeywordField(stored, added);
  return {
    state: "ready",
    value,
    charactersUsed: countChars(value),
    added,
    leftOut,
  };
}
