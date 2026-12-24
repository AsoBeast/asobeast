const SEPARATOR = '|';
const MAX_CURSOR_LENGTH = 200;
const FOUR_DIGIT_YEAR = /^(?!0000)\d{4}-/;
const ROW_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function encodeCursorParts(parts: readonly string[]): string {
  return Buffer.from(parts.join(SEPARATOR)).toString('base64url');
}

export function decodeCursorParts(value: string): string[] | null {
  if (value.length === 0 || value.length > MAX_CURSOR_LENGTH) return null;
  return Buffer.from(value, 'base64url').toString('utf8').split(SEPARATOR);
}

export function readInstant(value: string): Date | null {
  const instant = new Date(value);
  if (!FOUR_DIGIT_YEAR.test(value) || Number.isNaN(instant.getTime())) {
    return null;
  }
  return instant.toISOString() === value ? instant : null;
}

export const isRowId = (value: string): boolean => ROW_ID.test(value);
