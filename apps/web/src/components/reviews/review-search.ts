import {
  listingSegments,
  normalizeText,
  type ReviewItem,
} from "@asobeast/shared";
import { containsEmoji, matchesSearch } from "@/lib/search-text";

const QUOTED = /^"(.*)"$/;

export function phraseQuery(phrase: string): string {
  return `"${phrase}"`;
}

function wordedSegments(text: string): string[] {
  return listingSegments(text)
    .map(normalizeText)
    .filter((segment) => segment !== "");
}

export function quotedPhrase(query: string): string | null {
  const quoted = QUOTED.exec(query.trim());
  const segments = quoted ? wordedSegments(quoted[1]) : [];
  return segments.length === 1 ? segments[0] : null;
}

function mentionsPhrase(review: ReviewItem, phrase: string): boolean {
  return [review.title ?? "", review.text].some((field) =>
    listingSegments(field).some((segment) =>
      ` ${normalizeText(segment)} `.includes(` ${phrase} `),
    ),
  );
}

export function matchesReviewQuery(review: ReviewItem, query: string): boolean {
  const phrase = quotedPhrase(query);
  if (phrase !== null) {
    return (
      mentionsPhrase(review, phrase) &&
      containsEmoji([review.title ?? "", review.text], query)
    );
  }
  return matchesSearch(
    [
      review.title ?? "",
      review.text,
      review.userName ?? "",
      review.replyText ?? "",
      review.reply?.text ?? "",
      review.translation?.title ?? "",
      review.translation?.text ?? "",
    ],
    query,
  );
}
