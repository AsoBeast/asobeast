import type { MetadataField } from '@asobeast/shared';
import { unreadCouldHold } from '../metadata/keyword-coverage-judge';
import { STRONG_FIELDS } from '../metadata/strong-fields';
import type { ActionContext, ActionContextApp } from './action-context';
import { ActionMarketMetadata, appListings } from './action-market-metadata';
import type { ListingSubject } from './listing-loss';
import { auditFactorOf } from './rules/audit-fix-factor';
import { lintFieldOf } from './rules/metadata-fix-lint';

export interface ListingReadSubject extends ListingSubject {
  keywordId: string | null;
  lintField?: string | null;
  evidence?: unknown;
}

const SUBTITLE_READING_LINT_FIELDS: ReadonlySet<string> = new Set([
  'subtitle',
  'keywordField',
]);

export const lintFieldIn = ({
  lintField,
  evidence,
}: Pick<ListingReadSubject, 'lintField' | 'evidence'>): string | null =>
  lintField ?? lintFieldOf(evidence);

const lintReadsSubtitle = (subject: ListingReadSubject): boolean => {
  const field = lintFieldIn(subject);
  return field === null || SUBTITLE_READING_LINT_FIELDS.has(field);
};

const SUBTITLE_FACTOR = 'subtitle';

const auditReadsSubtitle = ({ evidence }: ListingReadSubject): boolean =>
  (auditFactorOf(evidence) ?? SUBTITLE_FACTOR) === SUBTITLE_FACTOR;

const keywordUnread = (
  listing: ActionMarketMetadata,
  keywordId: string | null,
  within?: readonly MetadataField[],
): boolean => {
  const row = listing.coverage.find((entry) => entry.keywordId === keywordId);
  return row !== undefined && unreadCouldHold(row, within);
};

export function unreadListing(
  app: ActionContextApp,
  subject: ListingReadSubject,
): boolean {
  if (subject.rule === 'audit.fix_factor') {
    return app.subtitleUnread && auditReadsSubtitle(subject);
  }
  const listing = appListings(app).find(
    (entry) => entry.country === subject.country,
  );
  if (listing === undefined) return false;
  switch (subject.rule) {
    case 'metadata.fix_lint':
      return listing.subtitleUnread && lintReadsSubtitle(subject);
    case 'keyword.add_uncovered':
      return keywordUnread(listing, subject.keywordId);
    case 'keyword.push_to_top10':
      return keywordUnread(
        listing,
        subject.keywordId,
        STRONG_FIELDS[app.store],
      );
    default:
      return false;
  }
}

export function unreadListingIn(
  context: ActionContext,
  subject: ListingReadSubject,
): boolean {
  const app = context.apps.find((candidate) => candidate.id === subject.appId);
  return app !== undefined && unreadListing(app, subject);
}
