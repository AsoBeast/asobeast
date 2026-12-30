import { isUnsegmented } from '@asobeast/shared';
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

  within(text: string): BrandName[] {
    return [...this.lengths].flatMap((length) =>
      Array.from(
        { length: Math.max(0, text.length - length + 1) },
        (_, start) => this.at(text.slice(start, start + length)),
      ).flat(),
    );
  }
}

const inflectionsOf = (word: string): string[] =>
  word.length < INFLECTION_STEM_CHARS
    ? pluralsOf(word)
    : [...pluralsOf(word), `${word.slice(0, INFLECTION_STEM_CHARS)}-`];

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

  const candidatesOf = (words: readonly string[]): BrandName[] => [
    ...words.flatMap(inflectionsOf).flatMap((form) => inflected.at(form)),
    ...words.filter(isUnsegmented).flatMap((word) => unsegmented.within(word)),
    ...joinedRuns(words).flatMap((run) => joined.at(run)),
  ];
  return (words) =>
    candidatesOf(words).some((name) => containsName(words, name));
}
