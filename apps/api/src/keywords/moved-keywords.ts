import { Prisma } from '@prisma/client';
import {
  ActionRule,
  contentWordsOf,
  tokenize,
  wordsToAdd,
} from '@asobeast/shared';
import { listingIn, NEWEST_FIRST } from '../apps/listing';
import { KeywordApp } from './keywords.support';

const MOVING_RULE: ActionRule = 'keyword.push_to_top10';
const UNSETTLED = ['OPEN', 'SNOOZED', 'DONE'];

export interface DroppedKeyword {
  keywordId: string;
  text: string;
  country: string;
}

const pairKey = (keywordId: string, country: string): string =>
  `${keywordId}\u0000${country}`;

async function pushedPairs(
  tx: Prisma.TransactionClient,
  app: KeywordApp,
  dropped: readonly DroppedKeyword[],
): Promise<Set<string>> {
  const actions = await tx.actionItem.findMany({
    where: {
      appId: app.id,
      rule: MOVING_RULE,
      status: { in: UNSETTLED },
      keywordId: { in: dropped.map((keyword) => keyword.keywordId) },
    },
    select: { keywordId: true, country: true, status: true, verifiedAt: true },
  });
  return new Set(
    actions
      .filter(({ status, verifiedAt }) => status !== 'DONE' || !verifiedAt)
      .map(({ keywordId, country }) => pairKey(keywordId ?? '', country)),
  );
}

async function strongWordsIn(
  tx: Prisma.TransactionClient,
  app: KeywordApp,
  country: string,
  localization: string,
): Promise<Set<string>> {
  const listings = await Promise.all(
    [null, localization].map((read) =>
      tx.appSnapshot.findFirst({
        where: { appId: app.id, ...listingIn(app.country, country, read) },
        orderBy: NEWEST_FIRST,
        select: { title: true, subtitle: true },
      }),
    ),
  );
  return new Set(
    listings.flatMap((listing) =>
      listing ? tokenize(`${listing.title} ${listing.subtitle ?? ''}`) : [],
    ),
  );
}

async function listedKeywordIds(
  tx: Prisma.TransactionClient,
  app: KeywordApp,
  localization: string,
  dropped: readonly DroppedKeyword[],
): Promise<string[]> {
  const countries = [...new Set(dropped.map((keyword) => keyword.country))];
  const words = new Map(
    await Promise.all(
      countries.map(
        async (country) =>
          [
            country,
            await strongWordsIn(tx, app, country, localization),
          ] as const,
      ),
    ),
  );
  return dropped
    .filter(({ text, country }) => {
      const present = words.get(country);
      return (
        present !== undefined &&
        contentWordsOf(text).length > 0 &&
        wordsToAdd(text, present).length === 0
      );
    })
    .map((keyword) => keyword.keywordId);
}

export async function movedKeywordIds(
  tx: Prisma.TransactionClient,
  app: KeywordApp,
  localization: string,
  dropped: readonly DroppedKeyword[],
): Promise<Set<string>> {
  if (dropped.length === 0) return new Set();
  const [pushed, listed] = await Promise.all([
    pushedPairs(tx, app, dropped),
    listedKeywordIds(tx, app, localization, dropped),
  ]);
  return new Set([
    ...dropped
      .filter(({ keywordId, country }) =>
        pushed.has(pairKey(keywordId, country)),
      )
      .map((keyword) => keyword.keywordId),
    ...listed,
  ]);
}
