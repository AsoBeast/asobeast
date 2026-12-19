import {
  decodeCursorParts,
  encodeCursorParts,
  isRowId,
  readInstant,
} from '../common/page-cursor';

export interface FeedCursor {
  createdAt: Date;
  id: string;
}

export function encodeCursor(row: FeedCursor): string {
  return encodeCursorParts([row.createdAt.toISOString(), row.id]);
}

export function decodeCursor(value: string): FeedCursor | null {
  const parts = decodeCursorParts(value);
  if (parts?.length !== 2) return null;
  const [instant, id] = parts;
  const createdAt = readInstant(instant);
  if (!createdAt || !isRowId(id)) return null;
  return { createdAt, id };
}
