import { AI_ANSWER_TIMEOUT_MS } from "@asobeast/shared";
import { matchesAnyOf } from "./route-match";

const READS_BEFORE_ANSWER_MS = 20_000;

export const AI_ANSWER_WAIT_MS = AI_ANSWER_TIMEOUT_MS + READS_BEFORE_ANSWER_MS;

export const waitsForAiAnswer = matchesAnyOf([
  "POST apps/:id/metadata/assistant",
  "POST actions/:id/explain",
  "POST apps/:id/reviews/:reviewId/reply/draft",
  "POST apps/:id/reviews/:reviewId/translation",
  "POST admin/ai/test",
]);
