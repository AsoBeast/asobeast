import {
  AppStoreLocalization,
  KEYWORD_FIELD_CHAR_LIMIT,
  KeywordCoverageRow,
  KeywordFieldSuggestion,
  fitsKeywordField,
  isPluralOf,
  keywordFieldChars,
  lintKeywordField,
  namesPrice,
  packKeywordField,
  parseKeywordField,
  tokenize,
  TrackedKeywordItem,
  wordsMissing,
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
  const written =
    localization === undefined || localization.startsWith('en')
      ? words.map(
          (word) =>
            trackedWords.find((singular) => isPluralOf(word, singular)) ?? word,
        )
      : words;
  return [...new Set(written)].join(' ');
};

const missingFrom = (text: string, held: ReadonlySet<string>): string =>
  wordsMissing(tokenize(text), held).join(' ');

function fieldAdditions(
  texts: readonly string[],
  listed: ReadonlySet<string>,
  keywordField: string,
): string[] {
  const saved = parseKeywordField(keywordField).phrases;
  const held = new Set(listed);
  const fitting: string[] = [];
  for (const text of texts) {
    const term = missingFrom(text, held);
    if (!term || !fitsKeywordField([...saved, ...fitting, term])) continue;
    fitting.push(term);
    for (const word of tokenize(term)) held.add(word);
  }
  const leftOut: string[] = [];
  for (const text of texts) {
    const term = missingFrom(text, held);
    const named = new Set(leftOut.flatMap(tokenize));
    if (term && missingFrom(term, named) === term) leftOut.push(term);
  }
  return packKeywordField([...fitting, ...leftOut]);
}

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

  const added = fieldAdditions(
    candidates.map((candidate) => candidate.text),
    listed,
    texts.keywordField,
  );
  const value = added.join(',');

  return {
    value,
    charactersUsed: keywordFieldChars(added),
    charactersLimit: KEYWORD_FIELD_CHAR_LIMIT,
    addedTerms: added,
    ...(localization ? { localization } : {}),
  };
}
