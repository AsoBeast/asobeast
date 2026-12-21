import {
  replyVariablesIn,
  reviewerName,
  type ReviewItem,
  type ReviewReplyTemplate,
  type ReviewReplyValues,
  type Store,
} from "@asobeast/shared";
import { graphemesOf } from "@/lib/text-fit";

const PREVIEW_LENGTH = 120;

export function templatesFor(
  templates: readonly ReviewReplyTemplate[],
  store: Store,
): ReviewReplyTemplate[] {
  return templates.filter(
    (template) => template.store === null || template.store === store,
  );
}

export function templateValues({
  review,
  store,
  appName,
}: {
  review: ReviewItem;
  store: Store;
  appName: string | null;
}): ReviewReplyValues {
  return {
    author: reviewerName(store, review.userName),
    app: appName,
    version: review.version,
  };
}

export function leftoverRange(text: string): [start: number, end: number] {
  const ranges = replyVariablesIn(text).map(
    (variable): [start: number, end: number] => {
      const token = `{${variable}}`;
      const start = text.indexOf(token);
      return [start, start + token.length];
    },
  );
  const [first] = ranges.sort(([a], [b]) => a - b);
  return first ?? [text.length, text.length];
}

export function templatePreview(text: string): string {
  const characters = graphemesOf(text.replace(/\s+/g, " "));
  return characters.length <= PREVIEW_LENGTH
    ? characters.join("")
    : `${characters.slice(0, PREVIEW_LENGTH).join("")}…`;
}
