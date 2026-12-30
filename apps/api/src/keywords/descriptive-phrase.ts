import { isUnsegmented } from '@asobeast/shared';
import { sameWord } from '../scoring/plurals';
import { SerpLeader } from '../scoring/score-signals';
import { leaderTitleWords } from './leader-names';
import { groupKey } from './leader-words';

export const DESCRIPTIVE_MIN_PUBLISHERS = 3;

const SEGMENTER = new Intl.Segmenter('en', { granularity: 'word' });
const DIGITS = /^\p{N}+$/u;
const ARABIC_ARTICLE = /^ال(?=\p{Script=Arabic}{2})/u;

const partsOf = (word: string): string[] =>
  isUnsegmented(word)
    ? [...SEGMENTER.segment(word)]
        .filter((part) => part.isWordLike)
        .map((part) => part.segment)
    : [word];

const withoutArticle = (word: string): string =>
  word.replace(ARABIC_ARTICLE, '');

const holdsPart = (titleWord: string, part: string): boolean =>
  isUnsegmented(part)
    ? titleWord.includes(part)
    : sameWord(withoutArticle(titleWord), withoutArticle(part));

export function describedByOthers(
  words: readonly string[],
  rivals: readonly SerpLeader[],
  publisher: string,
): boolean {
  const parts = words.flatMap(partsOf).filter((part) => !DIGITS.test(part));
  if (parts.length < 2) return false;
  const others = rivals
    .filter((leader) => groupKey(leader) !== publisher)
    .map((leader) => ({
      group: groupKey(leader),
      titleWords: leaderTitleWords(leader),
    }));
  const uses = (titleWords: readonly string[], part: string) =>
    titleWords.some((titleWord) => holdsPart(titleWord, part));
  const publishers = new Set(
    others
      .filter(({ titleWords }) => parts.some((part) => uses(titleWords, part)))
      .map(({ group }) => group),
  );
  return (
    publishers.size >= DESCRIPTIVE_MIN_PUBLISHERS &&
    parts.every((part) =>
      others.some(({ titleWords }) => uses(titleWords, part)),
    )
  );
}
