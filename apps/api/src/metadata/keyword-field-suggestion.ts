import {
  AppStoreLocalization,
  KEYWORD_FIELD_CHAR_LIMIT,
  KeywordCoverageRow,
  KeywordFieldSuggestion,
  isPluralOf,
  keywordFieldChars,
  lintKeywordField,
  namesPrice,
  packKeywordField,
  tokenize,
  TrackedKeywordItem,
  wordsToAdd,
} from '@asobeast/shared';
import { namesNoOtherApp } from '../keywords/keyword-class';
import { ListingFieldTexts } from './listing-field-audits';

export interface SuggestionListing {
  texts: ListingFieldTexts;
  appName: string | null;
}

const listedWords = ({
  title,
  subtitle,
  keywordField,
}: ListingFieldTexts): ReadonlySet<string> =>
  new Set([title, subtitle ?? '', keywordField].flatMap(tokenize));

const breaksFieldRule = (text: string, brandTokens: string[]): boolean =>
  lintKeywordField(text, { brandTokens }).some(
    ({ severity }) => severity === 'error',
  );

const candidateText = (
  text: string,
  localization: AppStoreLocalization | undefined,
  trackedWords: readonly string[],
  listed: ReadonlySet<string>,
): string => {
  const words = wordsToAdd(text, listed);
  return (
    localization === undefined || localization.startsWith('en')
      ? words.map(
          (word) =>
            trackedWords.find((singular) => isPluralOf(word, singular)) ?? word,
        )
      : words
  ).join(' ');
};

export function suggestKeywordField(
  tracked: TrackedKeywordItem[],
  coverage: KeywordCoverageRow[],
  localization: AppStoreLocalization | undefined,
  { texts, appName }: SuggestionListing,
): KeywordFieldSuggestion {
  const listed = listedWords(texts);
  const brandTokens = tokenize(appName ?? '');
  const eligible = tracked.filter(namesNoOtherApp);
  const trackedWords = [
    ...new Set(eligible.flatMap((item) => tokenize(item.text))),
  ];
  const uncovered = new Set(
    coverage.filter((row) => row.uncovered).map((row) => row.keywordId),
  );
  const candidates = eligible
    .filter((item) => uncovered.has(item.keywordId))
    .map((item) => ({
      text: candidateText(item.text, localization, trackedWords, listed),
      score: (item.volume ?? 0) * (item.relevance ?? 0),
    }))
    .filter(
      ({ text }) =>
        text.length > 0 &&
        !namesPrice(text) &&
        !breaksFieldRule(text, brandTokens),
    )
    .sort((a, b) => b.score - a.score);

  const added = packKeywordField([
    ...new Set(candidates.map((candidate) => candidate.text)),
  ]);
  const value = added.join(',');

  return {
    value,
    charactersUsed: keywordFieldChars(added),
    charactersLimit: KEYWORD_FIELD_CHAR_LIMIT,
    addedTerms: added,
    ...(localization ? { localization } : {}),
  };
}
