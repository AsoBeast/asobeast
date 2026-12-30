import { diffCaptions, includesCaption } from './caption-diff';

export interface SettledScreenshot {
  position: number;
  assetKey: string;
  status: string;
  caption: string | null;
  recipe: string | null;
}

export interface CaptionComparison {
  before: string[];
  after: string[];
  added: string[];
  removed: string[];
}

const isRead = (row: SettledScreenshot): boolean =>
  row.status === 'read' || row.status === 'blank';

const isUnread = (row: SettledScreenshot): boolean => row.status === 'failed';

export const isSettled = (rows: SettledScreenshot[]): boolean =>
  rows.length > 0 && rows.every((row) => isRead(row) || isUnread(row));

const recipeOf = (rows: SettledScreenshot[]): string | null => {
  const recipes = new Set(rows.filter(isRead).map((row) => row.recipe));
  return recipes.size === 1 ? [...recipes][0] : null;
};

const comparable = (
  before: SettledScreenshot[],
  after: SettledScreenshot[],
): boolean => {
  if (!isSettled(before) || !isSettled(after)) return false;
  const recipe = recipeOf(before);
  return recipe !== null && recipe === recipeOf(after);
};

const captionsOf = (rows: SettledScreenshot[]): string[] =>
  rows.flatMap((row) => (row.caption === null ? [] : [row.caption]));

const without = (captions: string[], dropped: string[]): string[] => {
  const left = [...dropped];
  return captions.filter((caption) => {
    const index = left.indexOf(caption);
    if (index !== -1) left.splice(index, 1);
    return index === -1;
  });
};

const isEmptied = (captions: string[], known: string[]): boolean =>
  captions.length > 0 && known.length === 0;

const lists = (rows: SettledScreenshot[], assetKey: string): boolean =>
  rows.some((row) => row.assetKey === assetKey);

const sharesCaption = (
  one: SettledScreenshot,
  other: SettledScreenshot,
): boolean =>
  one.caption !== null &&
  other.caption !== null &&
  includesCaption([one.caption], other.caption);

const hasMoved = (
  before: SettledScreenshot[],
  after: SettledScreenshot[],
): boolean =>
  after.some((row) => {
    const sameImage = before.filter((each) => each.assetKey === row.assetKey);
    const same =
      sameImage.length > 0
        ? sameImage
        : before.filter((each) => sharesCaption(each, row));
    return (
      same.length > 0 && !same.some((each) => each.position === row.position)
    );
  });

const unchangedPlaces = (
  before: SettledScreenshot[],
  after: SettledScreenshot[],
): number[] =>
  hasMoved(before, after)
    ? []
    : after
        .filter((row) => lists(before, row.assetKey))
        .map((row) => row.position);

const uncertainOf = (
  changed: string[],
  rows: SettledScreenshot[],
  other: SettledScreenshot[],
  unchanged: number[],
): string[] => {
  const stretchOf = (row: SettledScreenshot): number =>
    unchanged.filter((place) => place < row.position).length;
  const unread = other.filter(isUnread);
  const unreadStretches = unread
    .filter((row) => !lists(rows, row.assetKey))
    .map(stretchOf);
  const uncertain = captionsOf(
    rows.filter(
      (row) =>
        lists(unread, row.assetKey) || unreadStretches.includes(stretchOf(row)),
    ),
  );
  return changed.filter((caption) => uncertain.includes(caption));
};

export function compareCaptions(
  before: SettledScreenshot[],
  after: SettledScreenshot[],
): CaptionComparison | null {
  if (!comparable(before, after)) return null;
  const captions = { before: captionsOf(before), after: captionsOf(after) };
  const { added, removed } = diffCaptions(captions.before, captions.after);
  const unchanged = unchangedPlaces(before, after);
  const unknownNew = uncertainOf(added, after, before, unchanged);
  const unknownGone = uncertainOf(removed, before, after, unchanged);
  const known = {
    before: without(captions.before, unknownGone),
    after: without(captions.after, unknownNew),
  };
  if (
    isEmptied(captions.before, known.before) ||
    isEmptied(captions.after, known.after)
  ) {
    return null;
  }
  return {
    ...known,
    added: without(added, unknownNew),
    removed: without(removed, unknownGone),
  };
}
