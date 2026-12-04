import { Store } from '@prisma/client';
import { addUtcDays, countChars, STORE_FIELD_LIMITS } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { NormalizedApp } from '../store-providers/types';
import { toDateKey, utcDay } from './rankings.support';

export const PLAY_SHORT_DESCRIPTION_MAX_AGE_DAYS = 16;

const LONGEST_KEPT_TEXT =
  2 * STORE_FIELD_LIMITS.GOOGLE_PLAY.shortDescription!.limit;

export interface KeptShortDescription {
  text: string;
  seenOn: string;
}

export interface SecondLines {
  lines: ReadonlyMap<string, string | null>;
  seenOn: ReadonlyMap<string, string>;
}

const isShortDescription = (text: string): boolean =>
  text.trim() !== '' && countChars(text) <= LONGEST_KEPT_TEXT;

export async function keepPlayShortDescriptions(
  prisma: PrismaService,
  country: string,
  details: ReadonlyMap<string, Pick<NormalizedApp, 'summary'>>,
  day: Date,
): Promise<void> {
  const data = [...details]
    .map(([storeAppId, { summary = '' }]) => ({
      storeAppId,
      country,
      day,
      text: summary,
    }))
    .filter((row) => isShortDescription(row.text))
    .sort((a, b) => (a.storeAppId < b.storeAppId ? -1 : 1));
  if (data.length === 0) return;
  await prisma.playShortDescription.createMany({ data, skipDuplicates: true });
}

export async function keptShortDescriptions(
  prisma: PrismaService,
  { store, country }: { store: Store; country: string },
  storeAppIds: string[],
  shownDay: string,
): Promise<Map<string, KeptShortDescription>> {
  if (store !== Store.GOOGLE_PLAY || storeAppIds.length === 0) {
    return new Map();
  }
  const oldestDay = addUtcDays(
    shownDay,
    1 - PLAY_SHORT_DESCRIPTION_MAX_AGE_DAYS,
  );
  const rows = await prisma.playShortDescription.findMany({
    where: {
      storeAppId: { in: storeAppIds },
      country,
      day: { gte: utcDay(oldestDay), lte: utcDay(shownDay) },
    },
    orderBy: { day: 'desc' },
    distinct: ['storeAppId'],
    select: { storeAppId: true, text: true, day: true },
  });
  return new Map(
    rows.map(({ storeAppId, text, day }) => [
      storeAppId,
      { text, seenOn: toDateKey(day) },
    ]),
  );
}

export function withKeptShortDescriptions(
  captured: ReadonlyMap<string, string | null>,
  kept: ReadonlyMap<string, KeptShortDescription>,
): SecondLines {
  const missing = [...kept].filter(([storeAppId]) => !captured.has(storeAppId));
  return {
    lines: new Map([
      ...captured,
      ...missing.map(([storeAppId, { text }]) => [storeAppId, text] as const),
    ]),
    seenOn: new Map(
      missing.map(([storeAppId, { seenOn }]) => [storeAppId, seenOn]),
    ),
  };
}
