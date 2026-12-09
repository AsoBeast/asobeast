import {
  foldAccents,
  normalizeText,
  searchKey,
  TrackedKeywordItem,
} from '@asobeast/shared';

type Sibling = Pick<
  TrackedKeywordItem,
  'keywordId' | 'text' | 'country' | 'active'
>;

export interface AccentGroup {
  representativeId: string;
  memberIds: readonly string[];
}

export type AccentGroups = ReadonlyMap<string, AccentGroup>;

const hasMarks = (text: string): boolean => {
  const normalized = normalizeText(text);
  return normalized !== foldAccents(normalized);
};

const byPreference = (left: Sibling, right: Sibling): number =>
  Number(hasMarks(right.text)) - Number(hasMarks(left.text)) ||
  left.keywordId.localeCompare(right.keywordId);

const bucketsOf = (keywords: readonly Sibling[]): Sibling[][] => {
  const buckets = new Map<string, Sibling[]>();
  for (const keyword of keywords.filter(({ active }) => active)) {
    const key = `${keyword.country}:${searchKey(keyword.text)}`;
    buckets.set(key, [...(buckets.get(key) ?? []), keyword]);
  }
  return [...buckets.values()].filter(
    (members) => new Set(members.map(({ text }) => text)).size > 1,
  );
};

export function accentSiblings(keywords: readonly Sibling[]): AccentGroups {
  return new Map(
    bucketsOf(keywords).flatMap((members) => {
      const group: AccentGroup = {
        representativeId: [...members].sort(byPreference)[0].keywordId,
        memberIds: members.map((member) => member.keywordId),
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
  isCovered: (keywordId: string) => boolean,
): boolean {
  const group = groups.get(keywordId);
  return (
    group !== undefined &&
    (group.representativeId !== keywordId || group.memberIds.some(isCovered))
  );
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
