import { z } from "zod";

export const pageCursor = z
  .string()
  .max(200)
  .optional()
  .describe("The nextCursor of the previous answer.");

export function joinIds(ids: string[] | undefined): string | undefined {
  return ids && ids.length > 0 ? ids.join(",") : undefined;
}
