import type { ShelfPresencePage } from "@asobeast/shared";
import { formatDate, pluralize } from "@/lib/format";

export interface ShelfPageLine {
  main: string;
  note: string | null;
}

export interface ShelfEmptyState {
  title: string;
  body: string;
}

export const SHELF_EMPTY_PAGES: ShelfEmptyState = {
  title: "Nothing to read yet",
  body: "Add an App Store competitor to see which of their pages the store recommends your app on.",
};

export const SHELF_UNREAD_PAGES: ShelfEmptyState = {
  title: "No page is read on its latest capture",
  body: "Each competitor's You Might Also Like list is read with its next daily capture.",
};

export const SHELF_FOOTER =
  "Read once a day from the home storefront page of each App Store competitor you track. The store may recommend your app on pages you do not track, and a place is a guide, not a ranking.";

export function shelfEmptyState(
  pages: number,
  pagesRead: number,
): ShelfEmptyState | null {
  if (pages === 0) return SHELF_EMPTY_PAGES;
  if (pagesRead === 0) return SHELF_UNREAD_PAGES;
  return null;
}

export function shelfHeadline(
  onPages: number,
  pagesRead: number,
): string | null {
  if (onPages > 0) return `On ${onPages} of your competitors' pages`;
  if (pagesRead > 0) return "On none of your competitors' pages";
  return null;
}

export function shelfSubline(
  onPages: number,
  pagesRead: number,
  asOf: string | null,
): string | null {
  if (pagesRead === 0) return null;
  const listing = onPages === 0 ? "none of them" : `${onPages} of them`;
  const agreesWith = onPages === 0 ? pagesRead : onPages;
  return `${pluralize(pagesRead, "page")} read, ${listing} ${
    agreesWith === 1 ? "recommends" : "recommend"
  } your app. Latest read: ${formatDate(asOf)}.`;
}

export function shelfPageLine(page: ShelfPresencePage): ShelfPageLine {
  if (page.capturedOn === null) {
    return { main: "Not read on its latest capture", note: null };
  }
  if (page.position === null) {
    return {
      main: "Not listed",
      note:
        page.lastSeenOn === null
          ? null
          : `Last seen ${formatDate(page.lastSeenOn)}`,
    };
  }
  return {
    main:
      page.shelfSize === null
        ? `Place ${page.position}`
        : `Place ${page.position} of ${page.shelfSize}`,
    note:
      page.firstSeenOn === null
        ? null
        : `First seen ${formatDate(page.firstSeenOn)}`,
  };
}
