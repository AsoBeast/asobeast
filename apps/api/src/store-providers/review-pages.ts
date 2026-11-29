export const REVIEW_PAGES_MAX = 10;

export const reviewPagesWithin = (pages: number): number =>
  Math.min(Math.max(pages, 1), REVIEW_PAGES_MAX);
