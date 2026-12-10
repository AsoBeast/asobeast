import { normalizeText, searchKey, TrackedKeywordItem } from '@asobeast/shared';

type Sibling = Pick<
  TrackedKeywordItem,
  'keywordId' | 'text' | 'country' | 'active'
>;

export interface AccentGroup {
  representativeId: string;
  memberIds: readonly string[];
}

export type AccentGroups = ReadonlyMap<string, AccentGroup>;

export interface SiblingFacts {
  settles(keywordId: string): boolean;
  qualifies(keywordId: string): boolean;
}

const STROKE_LETTERS: ReadonlyMap<string, string> = new Map([
  ['đ', 'd'],
  ['ł', 'l'],
  ['ø', 'o'],
  ['ð', 'd'],
  ['ħ', 'h'],
  ['ı', 'i'],
  ['ß', 'ss'],
  ['æ', 'ae'],
  ['œ', 'oe'],
]);

export const siblingKey = (text: string): string =>
  [...searchKey(text)]
    .map((letter) => STROKE_LETTERS.get(letter) ?? letter)
    .join('');

const hasMarks = (text: string): boolean =>
  normalizeText(text) !== siblingKey(text);

const byPreference = (left: Sibling, right: Sibling): number =>
  Number(hasMarks(right.text)) - Number(hasMarks(left.text)) ||
  left.keywordId.localeCompare(right.keywordId);

const bucketsOf = (keywords: readonly Sibling[]): Sibling[][] => {
  const buckets = new Map<string, Sibling[]>();
  for (const keyword of keywords.filter(({ active }) => active)) {
    const key = `${keyword.country}:${siblingKey(keyword.text)}`;
    buckets.set(key, [...(buckets.get(key) ?? []), keyword]);
  }
  return [...buckets.values()].filter(
    (members) => new Set(members.map(({ text }) => text)).size > 1,
  );
};

export function accentSiblings(keywords: readonly Sibling[]): AccentGroups {
  return new Map(
    bucketsOf(keywords).flatMap((members) => {
      const memberIds = [...members]
        .sort(byPreference)
        .map((member) => member.keywordId);
      const group: AccentGroup = {
        representativeId: memberIds[0],
        memberIds,
      };
      return members.map((member): [string, AccentGroup] => [
        member.keywordId,
        group,
      ]);
    }),
  );
}

export function skippedForSibling(
  groups: AccentGroups,
  keywordId: string,
  facts: SiblingFacts,
): boolean {
  const group = groups.get(keywordId);
  if (group === undefined) return false;
  if (group.memberIds.some((id) => facts.settles(id))) return true;
  const advised =
    group.memberIds.find((id) => facts.qualifies(id)) ?? group.representativeId;
  return advised !== keywordId;
}

export function yieldsToRepresentative(
  groups: AccentGroups,
  keywordId: string,
  qualifies: (keywordId: string) => boolean,
): boolean {
  const group = groups.get(keywordId);
  return (
    group !== undefined &&
    group.representativeId !== keywordId &&
    qualifies(group.representativeId)
  );
}
