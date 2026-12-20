import { z } from "zod";
import {
  QUERY_BOUNDS,
  REVIEW_REPLY_STATES,
  REVIEW_SORTS,
} from "@asobeast/shared";
import { utcDate } from "./calendar-date";
import { defineReadTool, seg, type ReadTool } from "./define";

const appId = z.string().describe("The app id from list_apps.");

export const REVIEW_TOOLS: ReadTool[] = [
  defineReadTool({
    name: "list_reviews",
    title: "List reviews",
    description:
      "Recent store reviews for one app, optionally filtered by star score, app version, reply state or start date. Pass replyState=needs_reply to list the reviews that need a reply.",
    inputSchema: z.object({
      appId,
      score: z
        .number()
        .int()
        .min(QUERY_BOUNDS.reviewScore.min)
        .max(QUERY_BOUNDS.reviewScore.max)
        .optional()
        .describe("Only reviews with this star score (1-5)."),
      version: z
        .string()
        .optional()
        .describe("Only reviews left on this app version."),
      replyState: z
        .enum(REVIEW_REPLY_STATES)
        .optional()
        .describe(
          `Only reviews in this reply state (${REVIEW_REPLY_STATES.join(", ")}).`,
        ),
      from: utcDate
        .optional()
        .describe("Inclusive start date as a UTC date string (YYYY-MM-DD)."),
      sort: z
        .enum(REVIEW_SORTS)
        .optional()
        .describe(
          `Order reviews by ${REVIEW_SORTS.join(" or ")}. Defaults to newest on the server.`,
        ),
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
    request: ({ appId, score, version, replyState, from, sort, limit }) => ({
      path: `/apps/${seg(appId)}/reviews`,
      params: { score, version, replyState, from, sort, limit },
    }),
  }),
];
