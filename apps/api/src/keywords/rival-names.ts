import { hasInflectedStemScript, isUnsegmented } from '@asobeast/shared';
import { INFLECTION_STEM_CHARS, pluralsOf } from '../scoring/plurals';
import {
  type BrandName,
  containsName,
  JOINED_NAME_MIN_CHARS,
} from './brand-words';

class NameIndex {
  private readonly names = new Map<string, BrandName[]>();
  private readonly lengths = new Set<number>();

  add(key: string, name: BrandName): void {
    const listed = this.names.get(key);
    if (listed) listed.push(name);
    else this.names.set(key, [name]);
    this.lengths.add(key.length);
  }

  at(key: string): readonly BrandName[] {
    return this.names.get(key) ?? [];
  }

  piecesOf(text: string): string[] {
    return [...this.lengths].flatMap((length) =>
      Array.from(
        { length: Math.max(0, text.length - length + 1) },
        (_, start) => text.slice(start, start + length),
      ),
    );
  }
}

function inflectionsOf(word: string): string[] {
  const stem = word.slice(0, INFLECTION_STEM_CHARS);
  const inflects =
    stem.length === INFLECTION_STEM_CHARS &&
    Array.from(stem).every(hasInflectedStemScript);
  return inflects ? [...pluralsOf(word), `${stem}-`] : pluralsOf(word);
}

const joinedRuns = (words: readonly string[]): string[] =>
  words.flatMap((_, start) => {
    let joined = '';
    return words.slice(start).map((word) => (joined += word));
  });

function rarestWord(name: BrandName, uses: ReadonlyMap<string, number>) {
  const usesOf = (word: string) => uses.get(word) ?? 0;
  return name.reduce((rarest, word) =>
    usesOf(word) < usesOf(rarest) ? word : rarest,
  );
}

function usesOfWords(names: readonly BrandName[]): Map<string, number> {
  const uses = new Map<string, number>();
  for (const word of names.flat()) uses.set(word, (uses.get(word) ?? 0) + 1);
  return uses;
}

export function rivalNameFinder(
  names: readonly BrandName[],
): (words: readonly string[]) => boolean {
  const uses = usesOfWords(names);
  const inflected = new NameIndex();
  const unsegmented = new NameIndex();
  const joined = new NameIndex();
  for (const name of names) {
    const anchor = rarestWord(name, uses);
    if (isUnsegmented(anchor)) unsegmented.add(anchor, name);
    else for (const form of inflectionsOf(anchor)) inflected.add(form, name);
    const spelled = name.join('');
    if (spelled.length >= JOINED_NAME_MIN_CHARS) joined.add(spelled, name);
  }

  return (words) => {
    const holdsOneOf = (index: NameIndex, keys: readonly string[]): boolean =>
      keys.some((key) =>
        index.at(key).some((name) => containsName(words, name)),
      );
    return (
      holdsOneOf(inflected, words.flatMap(inflectionsOf)) ||
      words
        .filter(isUnsegmented)
        .some((word) => holdsOneOf(unsegmented, unsegmented.piecesOf(word))) ||
      holdsOneOf(joined, joinedRuns(words))
    );
  };
}
