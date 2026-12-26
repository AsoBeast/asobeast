import {
  contentWordsOf,
  countChars,
  ENGLISH_FUNCTION_WORDS,
  GENERIC_WORDS,
  readApart,
  tokenize,
  type ActionPlacement,
  type KeywordHoldRule,
  type MetadataField,
  type PlacementBlock,
  type PlacementRemoval,
} from "@asobeast/shared";
import { formatList, pluralize } from "@/lib/format";
import { KEYWORD_CLASS_LABELS } from "@/components/keywords/keyword-class";
import { METADATA_FIELD_LABELS } from "@/lib/metadata-display";

const named = (field: MetadataField): string =>
  METADATA_FIELD_LABELS[field].toLowerCase();

export const FIELD_NAME: Record<MetadataField, string> = {
  title: named("title"),
  subtitle: named("subtitle"),
  keywordField: named("keywordField"),
  description: "full description",
  promotionalText: named("promotionalText"),
  whatsNew: named("whatsNew"),
  shortDescription: named("shortDescription"),
};

const LISTING_CHECK = "a listing check";
const PLANNED_WORDS = "repeats-planned-words";
const FIELD_TAKEN = "field-taken";
const FIELD_UNSAVED = "keyword-field-unsaved";
const LEFTOVER_WORDS = "leftover-words";
const MOVE_UNRELEASED = "move-unreleased";

const BLOCK_REASON: Record<string, string> = {
  "policy-term": "a store policy term",
  "price-term": "a word about the price",
  "ads-claim": "a promise of no ads that your store page does not confirm",
  "repeats-title-word": "words already in your title",
  "repeats-subtitle-word": "words already in your subtitle",
  "contains-generic-word": "a word the App Store ignores",
  "contains-own-brand": "your own brand",
  "contains-competitor-brand": "a competitor's brand",
  "too-long": "too long for the field",
  "over-limit": "the store shows more text there than you can save",
  "not-covered": "the store would not match the phrase there",
  "keyword-stuffing": "a repeated word",
  "only-free-words": "words the App Store ignores",
  "leftover-words": "words that say nothing on their own",
  "nothing-to-replace": "the words already there are worth more",
  "too-many-keeps": "too many words there to keep",
};

const quoted = (text: string): string => `"${text}"`;

const wordsOf = (text: string): string[] => tokenize(text);

type ListedForms = NonNullable<ActionPlacement["forms"]>;

function alreadyListed(
  keyword: string,
  words: readonly string[],
  forms: ListedForms,
): string {
  const present = contentWordsOf(keyword).filter(
    (word) => !words.includes(word) && !Object.hasOwn(forms, word),
  );
  if (present.length === 0) return "";
  const verb = present.length === 1 ? "is" : "are";
  return ` (${formatList(present.map(quoted))} ${verb} already in your listing)`;
}

const formSentences = (forms: ListedForms): string =>
  Object.entries(forms)
    .map(
      ([word, form]) =>
        `. Your listing holds ${quoted(form)}, which counts for ${quoted(word)}`,
    )
    .join("");

export function addsEveryWord(
  keyword: string,
  placement: ActionPlacement,
): boolean {
  const words = wordsOf(placement.words);
  return contentWordsOf(keyword).every((word) => words.includes(word));
}

const isVisible = ({ field }: ActionPlacement): boolean =>
  field !== "keywordField";

const isLoneJoiningWord = (words: readonly string[]): boolean =>
  words.length === 1 && ENGLISH_FUNCTION_WORDS.has(words[0]);

const readsWhole = (keyword: string, placement: ActionPlacement): boolean =>
  addsEveryWord(keyword, placement) &&
  !wordsOf(keyword).some((word) => GENERIC_WORDS.has(word));

export function wordsToDraft(
  keyword: string | null,
  placement: ActionPlacement,
): string {
  if (
    keyword === null ||
    !isVisible(placement) ||
    !readApart(keyword, wordsOf(placement.words)) ||
    !readsWhole(keyword, placement)
  ) {
    return placement.words;
  }
  const longer = countChars(keyword) - countChars(placement.words);
  return placement.needs + longer <= placement.free ? keyword : placement.words;
}

function phraseSentence(
  keyword: string,
  placements: readonly ActionPlacement[],
): string {
  const whole = placements.every((placement) => readsWhole(keyword, placement));
  const example = whole ? `, such as ${quoted(keyword)} if it fits` : "";
  return `. In text people read, work them into a phrase that makes sense${example}`;
}

function scriptSentence(placements: readonly ActionPlacement[]): string {
  const foreign = placements.filter((placement) => placement.otherScript);
  if (foreign.length === 0) return "";
  const where =
    foreign.length === placements.length
      ? ""
      : ` in the ${formatList(foreign.map(({ field }) => FIELD_NAME[field]))}`;
  return `. The text around it${where} is in another script, so add it only if people in this market read both`;
}

export function placementStep(
  keyword: string,
  placements: readonly ActionPlacement[],
): string {
  const words = wordsOf(placements[0]?.words ?? keyword);
  const forms = placements[0]?.forms ?? {};
  const fields = placements
    .map((placement) => `the ${FIELD_NAME[placement.field]}`)
    .join(", or to ");
  const visible = placements.some(isVisible);
  const apart = visible && readApart(keyword, words);
  const added = apart
    ? `the words ${formatList(words.map(quoted))}`
    : quoted(words.join(" "));
  const phrase = apart
    ? phraseSentence(keyword, placements)
    : visible && isLoneJoiningWord(words)
      ? ". In text people read, work it into a phrase that makes sense"
      : "";
  return `Add ${added} to ${fields}${alreadyListed(keyword, words, forms)}${formSentences(forms)}${phrase}${scriptSentence(placements)}`;
}

export function removalStep(
  removes: PlacementRemoval,
  fields: readonly MetadataField[],
): string {
  const words = removes.words.split(",").map(quoted);
  const repeated = fields.map((field) => `the ${FIELD_NAME[field]}`);
  return `Then take ${formatList(words)} out of the ${FIELD_NAME[removes.field]}, so it does not repeat ${repeated.join(" or ")}`;
}

function freeClause(free: number): string {
  if (free <= 0) return "none are free";
  return free === 1 ? "1 is free" : `${free} are free`;
}

function replacement(keeps: readonly string[] | undefined): string {
  if (!keeps) return "replace weaker words";
  if (keeps.length === 0) {
    return "no better keyword you track uses the words there, so replace only as many characters as you need";
  }
  return `keep ${formatList(keeps.map(quoted))}, which your app name or better keywords you track use, and replace only as many of the other characters as you need`;
}

export function roomNote(placement: ActionPlacement): string | null {
  if (placement.room) return null;
  return `It needs ${pluralize(placement.needs, "character")} and ${freeClause(placement.free)}: ${replacement(placement.keeps)}`;
}

export function blockedStep(
  keyword: string,
  reasons: readonly PlacementBlock[],
  judgedFields?: string,
): string {
  if (reasons.includes(MOVE_UNRELEASED)) {
    return `Wait for the listing change that moves ${quoted(keyword)} out of the keyword field to go live; AsoBeast can advise it again if the change never goes out and the keyword still needs it`;
  }
  if (reasons.includes(FIELD_UNSAVED)) {
    return `Save this market's keyword field in AsoBeast first: no other field has room for ${quoted(keyword)}, and AsoBeast cannot see what the keyword field holds`;
  }
  if (reasons.includes(FIELD_TAKEN)) {
    return `Make the other keyword changes first: they take the space in your listing, so AsoBeast places ${quoted(keyword)} once they are live`;
  }
  if (
    reasons.length > 0 &&
    reasons.every((reason) => reason === PLANNED_WORDS)
  ) {
    return `Make the other keyword changes first: ${quoted(keyword)} shares words with them, so AsoBeast places it once they are live`;
  }
  if (
    reasons.length > 0 &&
    reasons.every((reason) => reason === LEFTOVER_WORDS)
  ) {
    return `Leave your title and subtitle as they are for ${quoted(keyword)}: the words missing there say nothing on their own`;
  }
  const phrases = [
    ...new Set(reasons.map((reason) => BLOCK_REASON[reason] ?? LISTING_CHECK)),
  ];
  const why = phrases.length > 0 ? ` (${formatList(phrases)})` : "";
  const refusal = judgedFields
    ? `Your ${judgedFields} cannot take ${quoted(keyword)} cleanly`
    : `No field takes ${quoted(keyword)} cleanly`;
  return `${refusal}${why}; keep tracking it as it is or pause it`;
}

export function brandCheckSteps(keyword: string): string[] {
  return [
    `See which apps lead the search for ${quoted(keyword)}: one of the first three may use it, or a part of it, as its name`,
    `If it holds another app's name, set the keyword's type to ${KEYWORD_CLASS_LABELS.competitorBrand} on the keywords page, and keep it out of your listing`,
    `If it does not, set its type to ${KEYWORD_CLASS_LABELS.generic}, or to ${KEYWORD_CLASS_LABELS.ownBrand} when it names your own app, and leave this action open: the next daily run judges the keyword again`,
  ];
}

const HOLD_WAIT: Record<KeywordHoldRule, (keyword: string) => string> = {
  "serp.hold_volatile": (keyword) => `the rankings for ${keyword} settle`,
  "rank.investigate_unexplained_drop": (keyword) =>
    `the drop in ${keyword} is explained`,
};

export function heldStep(keyword: string, heldBy: KeywordHoldRule): string {
  return `Wait until ${HOLD_WAIT[heldBy](quoted(keyword))} before changing your listing`;
}
