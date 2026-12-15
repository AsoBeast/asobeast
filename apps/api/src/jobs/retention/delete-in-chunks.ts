export const RETENTION_CHUNK_ROWS = 5_000;

export type DeleteChunk = (limit: number) => Promise<number>;

export async function deleteInChunks(
  deleteChunk: DeleteChunk,
  limit = RETENTION_CHUNK_ROWS,
): Promise<number> {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError(`a chunk holds at least one row, got ${limit}`);
  }
  let total = 0;
  let deleted: number;
  do {
    deleted = await deleteChunk(limit);
    total += deleted;
  } while (deleted >= limit);
  return total;
}
