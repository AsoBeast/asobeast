import { Store } from '@prisma/client';
import {
  countChars,
  KEYWORD_FIELD_CHAR_LIMIT,
  lintDescription,
  lintKeywordField,
  lintShortDescription,
  lintSubtitle,
  lintTitle,
  LintContext,
  LintIssue,
  MetadataField,
  MetadataFieldAudit,
  STORE_FIELD_LIMITS,
  tokenize,
} from '@asobeast/shared';

export interface ListingFieldTexts {
  title: string;
  subtitle: string | null;
  subtitleUnread?: boolean;
  summary: string | null;
  description: string;
  keywordField: string;
}

export const listingFieldTexts = (
  view: Omit<ListingFieldTexts, 'keywordField'> | undefined,
  keywordField: string,
): ListingFieldTexts => ({
  title: view?.title ?? '',
  subtitle: view?.subtitle ?? null,
  subtitleUnread: view?.subtitleUnread,
  summary: view?.summary ?? null,
  description: view?.description ?? '',
  keywordField,
});

export interface LintSubject {
  appName: string | null;
  competitorNames: readonly string[];
  trackedKeywords: readonly string[];
  ownNames?: readonly string[];
  languages?: readonly string[];
}

export const lintContextOf = (
  texts: Pick<ListingFieldTexts, 'title' | 'subtitle'>,
  subject: LintSubject,
): LintContext => ({
  titleWords: tokenize(texts.title),
  subtitleWords: tokenize(texts.subtitle ?? ''),
  brandTokens: tokenize(subject.appName ?? ''),
  competitorNames: [...subject.competitorNames],
  trackedKeywords: [...subject.trackedKeywords],
  ownNames: [...(subject.ownNames ?? [])],
  languages: [...(subject.languages ?? [])],
});

export const listingFieldAudits = (
  store: Store,
  texts: ListingFieldTexts,
  context: LintContext,
): MetadataFieldAudit[] =>
  store === Store.GOOGLE_PLAY
    ? playFieldAudits(texts, context)
    : appStoreFieldAudits(texts, context);

const PLAY_TRANSLATED_FIELDS: ReadonlySet<MetadataField> = new Set([
  'shortDescription',
  'description',
]);

export const isStoreTranslation = (
  store: Store,
  {
    field,
    chars,
    limit,
  }: Pick<MetadataFieldAudit, 'field' | 'chars' | 'limit'>,
): boolean =>
  store === Store.GOOGLE_PLAY &&
  PLAY_TRANSLATED_FIELDS.has(field) &&
  chars > limit;

const OVER_LIMIT = 'over-limit';
export const STORE_TRANSLATION = 'store-translation';

const storeTranslation = ({ chars, limit }: MetadataFieldAudit): LintIssue => ({
  rule: STORE_TRANSLATION,
  severity: 'info',
  message: `Google Play shows ${chars} characters here and lets you save only ${limit}, so this text is an automatic translation. Add your own translation in Play Console to replace it.`,
});

export function liveFieldAudits(
  store: Store,
  audits: readonly MetadataFieldAudit[],
  edited: ReadonlySet<MetadataField> = new Set(),
): MetadataFieldAudit[] {
  return audits.map((audit) =>
    isStoreTranslation(store, audit) && !edited.has(audit.field)
      ? {
          ...audit,
          issues: audit.issues.map((issue) =>
            issue.rule === OVER_LIMIT ? storeTranslation(audit) : issue,
          ),
        }
      : audit,
  );
}

function playFieldAudits(
  texts: ListingFieldTexts,
  context: LintContext,
): MetadataFieldAudit[] {
  const store = Store.GOOGLE_PLAY;
  const summary = texts.summary ?? '';
  return [
    fieldAudit(
      store,
      'title',
      texts.title,
      lintTitle(texts.title, 30, store, context),
    ),
    fieldAudit(
      store,
      'shortDescription',
      summary,
      lintShortDescription(summary, context, 80),
    ),
    fieldAudit(
      store,
      'description',
      texts.description,
      lintDescription(
        texts.description,
        STORE_FIELD_LIMITS.GOOGLE_PLAY.description!.limit,
        context.languages,
      ),
    ),
  ];
}

function appStoreFieldAudits(
  texts: ListingFieldTexts,
  context: LintContext,
): MetadataFieldAudit[] {
  const store = Store.APP_STORE;
  const subtitle = texts.subtitle ?? '';
  const keywordField =
    texts.keywordField.length > 0
      ? [
          fieldAudit(
            store,
            'keywordField',
            texts.keywordField,
            lintKeywordField(
              texts.keywordField,
              context,
              KEYWORD_FIELD_CHAR_LIMIT,
            ),
          ),
        ]
      : [];
  return [
    fieldAudit(
      store,
      'title',
      texts.title,
      lintTitle(texts.title, 30, store, context),
    ),
    {
      ...fieldAudit(
        store,
        'subtitle',
        subtitle,
        lintSubtitle(subtitle, context, 30),
      ),
      ...(texts.subtitleUnread ? { unread: true } : {}),
    },
    ...keywordField,
    fieldAudit(
      store,
      'description',
      texts.description,
      lintDescription(
        texts.description,
        STORE_FIELD_LIMITS.APP_STORE.description!.limit,
        context.languages,
      ),
    ),
  ];
}

function fieldAudit(
  store: Store,
  field: MetadataField,
  value: string,
  issues: MetadataFieldAudit['issues'],
): MetadataFieldAudit {
  const limit = STORE_FIELD_LIMITS[store][field]!;
  return {
    field,
    value,
    chars: countChars(value),
    limit: limit.limit,
    indexed: limit.indexed,
    issues,
  };
}
