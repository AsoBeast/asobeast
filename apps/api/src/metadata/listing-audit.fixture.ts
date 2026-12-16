import { Store } from '@prisma/client';
import type { TrackedKeywordItem } from '@asobeast/shared';
import { ListingTexts } from '../apps/listing-texts';
import { CoverageSources } from './keyword-coverage-judge';
import { ListingAuditInputs } from './listing-audit-builder';
import { fieldPhrases } from './listing-surfaces';

export const tracked = (text: string, country = 'us'): TrackedKeywordItem => ({
  keywordId: `kw_${text}_${country}`,
  text,
  country,
  source: 'MANUAL',
  active: true,
  latestPosition: null,
  latestDepth: null,
  previousPosition: null,
  positionDelta1d: null,
  positionDelta7d: null,
  traffic: null,
  difficulty: null,
  volume: null,
  relevance: null,
  opportunity: null,
  bucket: null,
  scoredAt: null,
  scoreProvenance: null,
  serpVolatility7d: null,
});

export const texts = (overrides: Partial<ListingTexts> = {}): ListingTexts => ({
  id: 's',
  title: '',
  subtitle: null,
  summary: null,
  description: '',
  ...overrides,
});

export const sourcesOf = (
  view: ListingTexts,
  keywordFields: { localization: string; phrases: string[] }[] = [],
  importedFields: string[] = [],
): CoverageSources => ({
  listings: new Map([['us', view]]),
  localized: new Map(),
  keywordFields: fieldPhrases(keywordFields),
  importedFields: new Set(importedFields),
});

export const inputs = (
  store: Store,
  view: ListingTexts,
  overrides: Partial<ListingAuditInputs> = {},
): ListingAuditInputs => ({
  app: { store, country: 'us', defaultLocalization: null },
  appName: 'AppName',
  market: 'us',
  localization: null,
  active: [],
  competitorNames: [],
  ownNames: [],
  sources: sourcesOf(view),
  view,
  editedFields: new Set(),
  ...overrides,
});
