import { z } from "zod";
import { QUERY_BOUNDS } from "@asobeast/shared";
import { defineReadTool, seg, type ReadTool } from "./define";

const appId = z.string().describe("The app id from list_apps.");
const score = z
  .number()
  .int()
  .min(QUERY_BOUNDS.reviewScore.min)
  .max(QUERY_BOUNDS.reviewScore.max)
  .optional()
  .describe("Only reviews with this star score (1-5).");
const version = z
  .string()
  .optional()
  .describe("Only reviews left on this app version.");

export const REVIEW_TOOLS: ReadTool[] = [
  defineReadTool({
    name: "list_reviews",
    title: "List reviews",
    description:
      "Recent store reviews for one app, optionally filtered by star score or app version.",
    inputSchema: z.object({
      appId,
      score,
      version,
      limit: z
        .number()
        .int()
        .min(QUERY_BOUNDS.reviewsLimit.min)
        .max(QUERY_BOUNDS.reviewsLimit.max)
        .optional()
        .describe(
          `Maximum number of reviews to return (${QUERY_BOUNDS.reviewsLimit.min}-${QUERY_BOUNDS.reviewsLimit.max}). Defaults to ${QUERY_BOUNDS.reviewsLimit.default}.`,
        ),
    }),
    request: ({ appId, score, version, limit }) => ({
      path: `/apps/${seg(appId)}/reviews`,
      params: { score, version, limit },
    }),
  }),
];
