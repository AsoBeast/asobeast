import {
  contentWordsOf,
  MetadataField,
  MetadataFieldAudit,
  titleSegmentsOf,
  tokenize,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { SwapFacts } from './field-swap';
import { KeywordSurfaces, keywordSurfaces } from './keyword-coverage-judge';
import { BuiltListingAudit, ListingAuditInputs } from './listing-audit-builder';

const SPACING_RULE = 'space-after-comma';

export function appNamesIn(title: string, provenName: string | null): string[] {
  const segments = titleSegmentsOf(title);
  const isProven = (segment: string): boolean =>
    tokenize(segment).join('') === provenName;
  if (!segments.some(isProven)) return segments;
  return segments.filter(
    (segment, index) =>
      index === 0 || isProven(segment) || contentWordsOf(segment).length <= 1,
  );
}

export function unwantedWords(
  fields: readonly MetadataFieldAudit[],
  field: MetadataField,
): ReadonlySet<string> {
  const issues = fields.find((entry) => entry.field === field)?.issues ?? [];
  return new Set(
    issues
      .filter(
        (issue) => issue.severity === 'error' && issue.rule !== SPACING_RULE,
      )
      .map((issue) => tokenize(issue.offendingText ?? ''))
      .filter((words) => words.length === 1)
      .flat(),
  );
}

const shows = (
  { surfaces, localized }: KeywordSurfaces,
  field: MetadataField,
  value: string,
): boolean =>
  [surfaces, ...localized.map((entry) => entry.surfaces)].some((read) =>
    read.some((surface) => surface.field === field && surface.value === value),
  );

export function swapFactsOf(
  audit: ListingAuditInputs,
  { fields }: Pick<BuiltListingAudit, 'fields'>,
  tracked: readonly TrackedKeywordItem[],
  provenName: string | null = null,
): SwapFacts {
  const { app, appName, market, sources } = audit;
  const readings = new Map(
    [...new Set(tracked.map((keyword) => keyword.country))].map((country) => [
      country,
      keywordSurfaces(app, country, sources),
    ]),
  );
  const title = fields.find((entry) => entry.field === 'title')?.value ?? '';
  return {
    names: [...new Set([appName ?? '', title])].flatMap((name) =>
      appNamesIn(name, provenName),
    ),
    keywordsIn: (field, value) => {
      const readers = new Set(
        [...readings]
          .filter(
            ([country, read]) =>
              country === market || shows(read, field, value),
          )
          .map(([country]) => country),
      );
      return tracked.filter((keyword) => readers.has(keyword.country));
    },
    unwantedIn: (field) => unwantedWords(fields, field),
  };
}
