import { countChars, STORE_FIELD_LIMITS } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { NormalizedApp } from '../store-providers/types';

const LONGEST_KEPT_TEXT =
  2 * STORE_FIELD_LIMITS.GOOGLE_PLAY.shortDescription!.limit;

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
