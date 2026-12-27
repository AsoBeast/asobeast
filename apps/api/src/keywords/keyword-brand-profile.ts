import { Store } from '@prisma/client';
import { newestHomeRaws } from '../apps/newest-home-snapshots';
import { PrismaService } from '../prisma/prisma.service';
import { extractRawFacts } from '../store-providers/raw-facts';
import { contentWords } from './brand-words';
import {
  BrandProfile,
  brandProfileOf,
  classifyKeyword,
  profileForListing,
} from './keyword-class';
import type { KeywordClassOf } from './keywords.mapper';

export async function loadBrandProfile(
  prisma: PrismaService,
  app: { id: string; store: Store },
): Promise<BrandProfile> {
  const [row, raws] = await Promise.all([
    prisma.app.findFirst({
      where: { id: app.id },
      select: {
        name: true,
        storeAppId: true,
        competitors: {
          where: { isCompetitor: true },
          orderBy: { createdAt: 'asc' },
          select: { name: true },
        },
      },
    }),
    newestHomeRaws(prisma, [app.id]),
  ]);
  return brandProfileOf({
    title: row?.name ?? null,
    developer: extractRawFacts(app.store, raws.get(app.id) ?? null)
      .developerName,
    storeAppId: row?.storeAppId ?? null,
    competitorTitles: row?.competitors.map((rival) => rival.name) ?? [],
  });
}

export type MarketProfileOf = (country: string) => BrandProfile;

export function marketProfiles(
  profile: BrandProfile,
  texts: {
    snapshotText: string;
    marketTexts?: ReadonlyMap<string, string>;
    marketTitles?: ReadonlyMap<string, readonly string[]>;
  },
): MarketProfileOf {
  const profiles = new Map<string, BrandProfile>();
  return (country) => {
    const known = profiles.get(country);
    if (known) return known;
    const market = profileForListing(profile, {
      words: contentWords(
        texts.marketTexts?.get(country) ?? texts.snapshotText,
      ),
      titles: texts.marketTitles?.get(country) ?? [],
    });
    profiles.set(country, market);
    return market;
  };
}

export const keywordClassifier =
  (profileOf: MarketProfileOf): KeywordClassOf =>
  ({ text, country, flags, serpRelevance, leaders }) =>
    classifyKeyword(
      { text, flags, serpRelevance, leaders },
      profileOf(country),
    );
