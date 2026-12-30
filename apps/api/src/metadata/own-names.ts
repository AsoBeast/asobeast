import { Store } from '@prisma/client';
import { ownNamesOf, tokenize } from '@asobeast/shared';
import { HOME_LISTING, NEWEST_FIRST } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';
import { joinInitialisms, LEGAL_FORMS } from '../scoring/serp-flags';
import {
  showsNoAds,
  storeDeveloperNameOf,
  storePackageIdOf,
} from '../store-providers/raw-facts';

interface IdentifiedApp {
  id: string;
  store: Store;
  storeAppId: string;
}

const companyWordsOf = (developer: string | null): string[] =>
  tokenize(joinInitialisms(developer ?? '')).filter(
    (word) => !LEGAL_FORMS.has(word),
  );

export function storeOwnNames(
  store: Store,
  developer: string | null,
  storeAppId: string,
): string[] {
  if (store !== Store.GOOGLE_PLAY) return [];
  const names = ownNamesOf(developer, storeAppId);
  const company = companyWordsOf(developer).join(' ');
  return company.length > 0 ? [...names, company] : names;
}

export function provenNameOf(
  developer: string | null,
  packageId: string | null,
): string | null {
  const company = companyWordsOf(developer).join('');
  const product = tokenize(packageId?.split('.').at(-1) ?? '').join('');
  return company.length > 0 && company === product ? company : null;
}

async function homeListingRaw(
  prisma: PrismaService,
  appId: string,
): Promise<unknown> {
  const snapshot = await prisma.appSnapshot.findFirst({
    where: { appId, ...HOME_LISTING },
    orderBy: NEWEST_FIRST,
    select: { raw: true },
  });
  return snapshot?.raw;
}

export interface OwnListing {
  ownNames: string[];
  adFree: boolean;
}

export async function loadOwnListing(
  prisma: PrismaService,
  { id, store, storeAppId }: IdentifiedApp,
): Promise<OwnListing> {
  if (store !== Store.GOOGLE_PLAY) return { ownNames: [], adFree: false };
  const raw = await homeListingRaw(prisma, id);
  return {
    ownNames: storeOwnNames(store, storeDeveloperNameOf(raw), storeAppId),
    adFree: showsNoAds(raw),
  };
}

export async function loadOwnNames(
  prisma: PrismaService,
  app: IdentifiedApp,
): Promise<string[]> {
  const { ownNames } = await loadOwnListing(prisma, app);
  return ownNames;
}

export async function loadProvenName(
  prisma: PrismaService,
  { id, store, storeAppId }: IdentifiedApp,
): Promise<string | null> {
  const raw = await homeListingRaw(prisma, id);
  return provenNameOf(
    storeDeveloperNameOf(raw),
    store === Store.GOOGLE_PLAY ? storeAppId : storePackageIdOf(raw),
  );
}

export async function loadPaid(
  prisma: PrismaService,
  appId: string,
): Promise<boolean> {
  const snapshot = await prisma.appSnapshot.findFirst({
    where: { appId, ...HOME_LISTING },
    orderBy: NEWEST_FIRST,
    select: { price: true },
  });
  return (snapshot?.price ?? 0) > 0;
}
