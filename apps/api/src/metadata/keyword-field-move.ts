import { contentWordsOf, PlacementRemoval, tokenize } from '@asobeast/shared';

const PHRASE_SEPARATOR = ',';

const phraseWithout = (phrase: string, moved: ReadonlySet<string>): string =>
  tokenize(phrase).some((token) => moved.has(token))
    ? contentWordsOf(phrase)
        .filter((word) => !moved.has(word))
        .join(' ')
    : phrase.trim();

export function withoutWords(field: string, words: readonly string[]): string {
  const moved = new Set(words.flatMap((word) => tokenize(word)));
  return field
    .split(PHRASE_SEPARATOR)
    .map((phrase) => phraseWithout(phrase, moved))
    .filter((phrase) => phrase.length > 0)
    .join(PHRASE_SEPARATOR);
}

export function keywordFieldRemoval(
  keywordField: string,
  words: string,
): PlacementRemoval | null {
  const held = new Set(tokenize(keywordField));
  const removed = [...new Set(tokenize(words))].filter((token) =>
    held.has(token),
  );
  return removed.length === 0
    ? null
    : { field: 'keywordField', words: removed.join(PHRASE_SEPARATOR) };
}
