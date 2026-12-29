import type { TrackedKeywordItem } from '@asobeast/shared';
import {
  ActionAnchor,
  anchorExpired,
  KEYWORD_ANCHOR_MAX_DAYS,
} from '../action-anchors';
import {
  droppedSince,
  Market,
  UNEXPLAINED_KEYWORD_LOOKBACK_DAYS,
  UNEXPLAINED_MIN_DROPPED_KEYWORDS,
} from './unexplained-drop-market';
import { dateBefore } from './window';

export interface FallenKeywords {
  down: boolean;
  mayBeDown: boolean;
}

function keywordIdOf(keyword: unknown): string[] {
  return typeof keyword === 'object' &&
    keyword !== null &&
    'keywordId' in keyword &&
    typeof keyword.keywordId === 'string'
    ? [keyword.keywordId]
    : [];
}

export function namedIds(evidence: unknown): string[] {
  return typeof evidence === 'object' &&
    evidence !== null &&
    'droppedKeywords' in evidence &&
    Array.isArray(evidence.droppedKeywords)
    ? evidence.droppedKeywords.flatMap(keywordIdOf)
    : [];
}

export const fallenSinceAnchor = (
  { app, rankDropThreshold }: Market,
  anchor: ActionAnchor,
  keywords: TrackedKeywordItem[],
): string[] =>
  droppedSince(
    app,
    keywords,
    dateBefore(anchor.since, UNEXPLAINED_KEYWORD_LOOKBACK_DAYS),
    rankDropThreshold,
  ).map(({ keywordId }) => keywordId);

function possiblyDown(market: Market, anchor: ActionAnchor): Set<string> {
  const tracked = market.app.keywordsByCountry.get(market.country) ?? [];
  const activeIds = new Set(market.active.map(({ keywordId }) => keywordId));
  return new Set([
    ...fallenSinceAnchor(market, anchor, tracked),
    ...namedIds(anchor.evidence).filter(
      (keywordId) => !activeIds.has(keywordId),
    ),
  ]);
}

export function namedAreBack(market: Market, anchor: ActionAnchor): boolean {
  const named = namedIds(anchor.evidence);
  const down = possiblyDown(market, anchor);
  return (
    named.length >= UNEXPLAINED_MIN_DROPPED_KEYWORDS &&
    !named.some((keywordId) => down.has(keywordId))
  );
}

export function fallenKeywords(
  market: Market,
  anchor: ActionAnchor,
): FallenKeywords {
  if (anchorExpired(anchor, market.now, KEYWORD_ANCHOR_MAX_DAYS)) {
    return { down: false, mayBeDown: false };
  }
  return {
    down:
      fallenSinceAnchor(market, anchor, market.active).length >=
      UNEXPLAINED_MIN_DROPPED_KEYWORDS,
    mayBeDown:
      possiblyDown(market, anchor).size >= UNEXPLAINED_MIN_DROPPED_KEYWORDS,
  };
}
