---
paths:
  - "apps/api/src/apps/shelf-recorder.ts"
  - "apps/api/src/competitors/competitor-shelf-presence.service.ts"
  - "apps/api/src/store-providers/app-store-page.ts"
  - "apps/web/src/components/competitors/ShelfPresencePanel.tsx"
  - "apps/web/src/components/competitors/shelf-presence.ts"
  - "packages/mcp-tools/src/competitors.ts"
---

# Shelf rules

## Domain rule 28: A You Might Also Like row is written only by `ShelfRecorder` from the page its capture already read, never by an extra store request; the read covers tracked pages only

The row:

- `ShelfEntry` (global, no policy, listed in `SHARED_STORE_TABLES`) is keyed on `store, hostStoreAppId, country, date, position` and indexed by the listed app (`store, listedStoreAppId, country, date`), like `SerpEntry`: one App Store product page serves every workspace that tracks the app. It carries the title, developer and icon as the page showed them, never an `App` id.
- `ShelfRecorder.record` (`apps/api/src/apps/shelf-recorder.ts`) is the only writer. It runs inside the capture transaction (`ListingCaptureService`, `AppCaptureService`), takes a page level advisory lock, deletes the page's rows of that UTC day and writes the list in the store's order, so the next capture of the same day replaces them. An empty list stores no row and still counts as read.
- `AppSnapshot.shelfItemCount` says whether a page was read: null when the page or its list was not read (every Google Play snapshot), 0 when the list is empty, the row count otherwise.
- The list comes from the product page document the capture already loaded (`readSimilarShelfDocument` in `app-store-page.ts`: `similarItems`, then `similarItemsDownloading`). A page without a readable list is a soft path: a warning is logged and `shelfItemCount` stays null. No capture makes a store request for a shelf, and nothing is backfilled.
- `RETENTION_SHELF_DAYS` (365 by default, `0` keeps forever) prunes the rows in the daily retention job.

The read:

- `GET /apps/{id}/competitors/shelf-presence` (`CompetitorShelfPresenceService`) loads the caller's App Store competitors under row level security first, then runs one indexed `shelfEntry` query by their store ids, the app's home storefront and the app's store id. A page in the answer is identified by the workspace's own `App` row id. A Google Play app answers 400.
- The answer is latest only: `position` is the row on the day of the competitor's latest home snapshot that read its page (`capturedOn`), `firstSeenOn` and `lastSeenOn` are its oldest and newest days, `pagesRead` counts the pages with a `capturedOn` and `onPages` the pages with a `position`.
- The wording is the same in the web card, the MCP read tool `shelf_presence` and the docs: on N of your competitors' pages; the counts cover the pages of the tracked App Store competitors, never the whole store; the place is a guide, not a ranking, shown as plain text with no grade. No history chart, no change event and no alert in this phase.

The web card:

- `ShelfPresencePanel` on the competitors page renders nothing for a Google Play app and sends no request; its sentences live in `shelf-presence.ts` beside it.
