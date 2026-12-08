import { NormalizedApp } from '../store-providers/types';

interface SubtitleRead {
  subtitle: string | null;
  subtitleUnread: boolean;
}

export const subtitleIsUnread = (
  normalized: Pick<
    NormalizedApp,
    'subtitle' | 'subtitleUnavailable' | 'subtitleForeign'
  >,
): boolean =>
  (normalized.subtitleUnavailable === true ||
    normalized.subtitleForeign === true) &&
  (normalized.subtitle ?? null) === null;

export function settledBaseline<T extends SubtitleRead>(
  previous: T | null,
  next: SubtitleRead,
): T | null {
  return previous !== null && (previous.subtitleUnread || next.subtitleUnread)
    ? { ...previous, subtitle: next.subtitle }
    : previous;
}
