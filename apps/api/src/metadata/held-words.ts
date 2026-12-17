import { contentWordsOf, listedFormOf, tokenize } from '@asobeast/shared';

const JOINED_WORDS_MAX = 3;

export interface HeldWords {
  words: ReadonlySet<string>;
  whole: boolean;
}

interface Run {
  from: number;
  words: string[];
}

const runsOf = (words: readonly string[]): Run[] =>
  words.flatMap((_, from) =>
    Array.from(
      { length: Math.min(JOINED_WORDS_MAX, words.length - from) },
      (_run, extra) => ({ from, words: words.slice(from, from + extra + 1) }),
    ),
  );

export function heldWordsIn(value: string): (text: string) => HeldWords {
  const listed = tokenize(value);
  const present = new Set(listed);
  const byJoined = new Map<string, Set<string>>();
  for (const { words } of runsOf(listed)) {
    const joined = words.join('');
    const held = byJoined.get(joined) ?? new Set<string>();
    words.forEach((word) => held.add(word));
    byJoined.set(joined, held);
  }
  const forms = new Map<string, readonly string[]>();
  const formsOf = (word: string): readonly string[] => {
    const known = forms.get(word);
    if (known) return known;
    const form = listedFormOf(word, present);
    const found = form === null ? [] : [form];
    forms.set(word, found);
    return found;
  };
  return (text) => {
    const content = new Set(contentWordsOf(text));
    const matched = new Set<string>();
    const held = new Set<string>();
    for (const { words } of runsOf(tokenize(text))) {
      if (!words.some((word) => content.has(word))) continue;
      const found = [
        ...(byJoined.get(words.join('')) ?? []),
        ...(words.length === 1 ? formsOf(words[0]) : []),
      ];
      if (found.length === 0) continue;
      words.forEach((word) => matched.add(word));
      found.forEach((word) => held.add(word));
    }
    return {
      words: held,
      whole:
        content.size > 0 && [...content].every((word) => matched.has(word)),
    };
  };
}
