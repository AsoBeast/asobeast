import { tokenize } from '../text';

export const OWN_NAME_PREFIX_MIN_CHARS = 5;

const joinedWords = (text: string): string => tokenize(text).join('');

export const ownNamesOf = (
  developer: string | null,
  packageId: string,
): string[] =>
  [developer ?? '', ...packageId.split('.')].filter(
    (name) => name.trim().length > 0,
  );

export function namesTheApp(
  title: string,
  ownNames: readonly string[],
): boolean {
  const name = joinedWords(title);
  return (
    name.length > 0 &&
    ownNames.some((own) => {
      const candidate = joinedWords(own);
      return (
        candidate === name ||
        (name.length >= OWN_NAME_PREFIX_MIN_CHARS && candidate.startsWith(name))
      );
    })
  );
}

export function opensWithOwnName(
  title: string,
  ownNames: readonly string[],
): boolean {
  const words = tokenize(title);
  const openings = new Set(
    words.slice(1).map((_, extra) => words.slice(0, extra + 2).join('')),
  );
  return ownNames.some((own) => openings.has(joinedWords(own)));
}
