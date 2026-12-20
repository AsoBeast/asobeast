import { AI_ANSWER_TIMEOUT_MS } from "@asobeast/shared";

const READS_BEFORE_ANSWER_MS = 20_000;

export const AI_ANSWER_WAIT_MS = AI_ANSWER_TIMEOUT_MS + READS_BEFORE_ANSWER_MS;

const AI_ANSWER_ROUTES = [
  "apps/:id/metadata/assistant",
  "actions/:id/explain",
  "apps/:id/reviews/:reviewId/reply/draft",
  "apps/:id/reviews/:reviewId/translation",
  "admin/ai/test",
].map((route) => route.split("/"));

export function waitsForAiAnswer(method: string, segments: string[]): boolean {
  return (
    method === "POST" &&
    AI_ANSWER_ROUTES.some(
      (route) =>
        route.length === segments.length &&
        route.every(
          (part, index) => part.startsWith(":") || part === segments[index],
        ),
    )
  );
}
