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
          "Only reviews in this reply state. needs_reply: no reply yet; drafted: a reply is saved but not marked as replied; replied: the store shows a reply or it was marked as replied; updated: the reviewer edited the review after the Google Play reply, so read it again.",
        ),
      from: utcDate
        .optional()
        .describe(
          "Only reviews written on or after this UTC date (YYYY-MM-DD).",
        ),
      sort: z
        .enum(REVIEW_SORTS)
        .optional()
        .describe(
          "Order of the reviews: newest (default), or lowest for the lowest star scores first.",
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
