import { formatNumber } from "@/lib/format";
import type { SuggestedKeywordField } from "@/lib/keyword-field-suggestion";

export const SUGGESTION_NOTICE =
  "Suggestions come from fixed rules over your stored data and can be wrong. Check them before you change your listing.";

export const KEYWORD_FIELD_SUGGESTION_NOTICE: Record<
  Exclude<SuggestedKeywordField["state"], "covered">,
  string
> = {
  ready:
    "This is your saved keyword field with the new words at the end. Check that it matches the one in App Store Connect and that the new words fit your app, because suggestions can be wrong.",
  full: "Your saved keyword field has no room for these words. Take out a weaker word if one of these matters more, and check them first, because suggestions can be wrong.",
  unsaved:
    "These are the words your listing still lacks for your tracked keywords, not a whole keyword field. Save your current field here first, and AsoBeast shows it with the words that still fit. Check them first, because suggestions can be wrong.",
  unlisted:
    "These are the words your listing still lacks for your tracked keywords, not a whole keyword field. AsoBeast does not list this localization for your app. If your app ships it in App Store Connect, add it here first, then save its keyword field. Check the words first, because suggestions can be wrong.",
  unknown:
    "These are the words this listing still lacks for your tracked keywords, not a whole keyword field. Suggestions can be wrong.",
};

export const leftOutNote = (count: number): string =>
  ` (${formatNumber(count)} more ${count === 1 ? "does" : "do"} not fit)`;

export const ACTION_STEPS_NOTICE =
  "These steps come from your tracked data, which cannot show everything about your app. Check that they fit before you act on them.";
