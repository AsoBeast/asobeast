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

const placesOnlyIn = (
  rows: SettledScreenshot[],
  other: SettledScreenshot[],
): number[] => {
  const listed = new Set(other.map((row) => row.assetKey));
  return rows
    .filter((row) => isUnread(row) && !listed.has(row.assetKey))
    .map((row) => row.position);
};

export function compareCaptions(
  before: SettledScreenshot[],
  after: SettledScreenshot[],
): CaptionComparison | null {
  if (!comparable(before, after)) return null;
  const images = new Set(
    [...before, ...after].filter(isUnread).map((row) => row.assetKey),
  );
  const places = new Set([
    ...placesOnlyIn(before, after),
    ...placesOnlyIn(after, before),
  ]);
  if (places.size > 0 && before.length !== after.length) return null;

  const isLeftOut = (row: SettledScreenshot): boolean =>
    images.has(row.assetKey) || places.has(row.position);
  const captions = {
    before: captionsOf(before.filter((row) => !isLeftOut(row))),
    after: captionsOf(after.filter((row) => !isLeftOut(row))),
  };
  const { added, removed } = diffCaptions(captions.before, captions.after);
  const moved =
    captionsOf(before.filter(isLeftOut)).some((caption) =>
      includesCaption(added, caption),
    ) ||
    captionsOf(after.filter(isLeftOut)).some((caption) =>
      includesCaption(removed, caption),
    );
  return moved ? null : { ...captions, added, removed };
}
