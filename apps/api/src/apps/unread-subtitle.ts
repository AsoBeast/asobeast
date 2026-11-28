import { Prisma } from '@prisma/client';
import { NormalizedApp } from '../store-providers/types';

const isJsonObject = (value: unknown): value is Prisma.InputJsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const subtitleWasUnread = (raw: unknown): boolean =>
  isJsonObject(raw) && raw.subtitleUnread === true;

export function rawWithUnreadSubtitle(
  normalized: Pick<NormalizedApp, 'raw' | 'subtitle' | 'subtitleUnavailable'>,
): Prisma.InputJsonValue {
  const unread =
    normalized.subtitleUnavailable === true &&
    (normalized.subtitle ?? null) === null;
  return unread && isJsonObject(normalized.raw)
    ? { ...normalized.raw, subtitleUnread: true }
    : normalized.raw;
}

export function settledBaseline<
  T extends { subtitle: string | null; raw: unknown },
>(previous: T | null, next: { subtitle: string | null }): T | null {
  return previous !== null &&
    previous.subtitle === null &&
    subtitleWasUnread(previous.raw)
    ? { ...previous, subtitle: next.subtitle }
    : previous;
}
