import { Store } from '@prisma/client';
import type { KeywordBreakdownSegment, SerpEntryItem } from '@asobeast/shared';
import { placementJudge } from './serp-placement';

type ListingLine = Pick<
  SerpEntryItem,
  | 'placement'
  | 'subtitle'
  | 'subtitleSegments'
  | 'shortDescription'
  | 'shortDescriptionSegments'
>;

interface ListedRow {
  storeAppId: string;
  title: string;
}

const subtitleLine = (
  subtitle: string | null | undefined,
  segments: KeywordBreakdownSegment[] | undefined,
): ListingLine => ({
  ...(subtitle !== undefined ? { subtitle } : {}),
  ...(segments ? { subtitleSegments: segments } : {}),
});

const shortDescriptionLine = (
  text: string | undefined,
  segments: KeywordBreakdownSegment[] | undefined,
): ListingLine => ({
  ...(text !== undefined ? { shortDescription: text } : {}),
  ...(segments ? { shortDescriptionSegments: segments } : {}),
});

export function listingJudge(
  store: Store,
  keyword: string,
  secondLines: ReadonlyMap<string, string | null>,
): (row: ListedRow) => ListingLine {
  const judge = placementJudge(keyword);
  const play = store === Store.GOOGLE_PLAY;
  return (row) => {
    const known = secondLines.get(row.storeAppId);
    const second = play ? (known ?? undefined) : known;
    const { placement, secondSegments } = judge(row.title, second);
    return {
      ...(placement ? { placement } : {}),
      ...(play
        ? shortDescriptionLine(second ?? undefined, secondSegments)
        : subtitleLine(second, secondSegments)),
    };
  };
}
