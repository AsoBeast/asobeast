---
paths:
  - "apps/api/src/apps/shelf-recorder.ts"
  - "apps/api/src/competitors/competitor-shelf-presence.service.ts"
  - "apps/api/src/store-providers/app-store-page.ts"
  - "apps/api/src/store-providers/app-store-shelf.ts"
  - "apps/web/src/components/competitors/ShelfPresencePanel.tsx"
  - "apps/web/src/components/competitors/shelf-presence.ts"
  - "packages/mcp-tools/src/competitors.ts"
---

# Shelf rules

## Domain rule 29: A You Might Also Like row is written only by `ShelfRecorder` from the page its capture already read, never by an extra store request; the read covers tracked pages only

The row:

- `ShelfEntry` (global, no policy, listed in `SHARED_STORE_TABLES`) is keyed on `store, hostStoreAppId, country, date, position` and indexed by the listed app (`store, listedStoreAppId, country, date`), like `SerpEntry`: one App Store product page serves every workspace that tracks the app. It carries the listed app's store id and its place, never an `App` id.
- `ShelfRead` (global, no policy, listed in `SHARED_STORE_TABLES`) sits beside it, keyed on `store, hostStoreAppId, country, date`: one row per page and UTC day saying the page was read, with `size` the number of items on the list (0 for an empty list) and `capturedAt` the moment of the read. No relation, no owner, no `workspaceId`.
- `ShelfRecorder.record` (`apps/api/src/apps/shelf-recorder.ts`) is the only writer. It runs inside the capture transaction (`ListingCaptureService`, `AppCaptureService`), takes a page level advisory lock, deletes the page's rows of that UTC day, upserts the day's `ShelfRead` row and writes the list in the store's order, so the next capture of the same day replaces the read and the rows together. An empty list writes the read row with size 0 and no item rows, and an unread shelf (`similarShelf` undefined, every Google Play page) writes nothing.
- The list comes from the product page document the capture already loaded (`readSimilarShelfDocument` in `app-store-page.ts`: `similarItems`, then `similarItemsDownloading`; the provider's shelf mapping sits in `app-store-shelf.ts` beside it). A page without a readable list is a soft path: a warning is logged and no read is stored. A shelf that is present but carries no `items` array throws into the same soft path, so a malformed shelf is never recorded as an empty one, and a page whose server data carries neither shelf key is unread the same way, so a page of an unknown shape is never recorded as a list that leaves the app out. A shelf with an item that carries no numeric `adamId` is unread too, so an entry the page does not name never shifts the places after it. A shelf with an `items` array, an empty one included, is a read, named for the key it came from, the downloading key included. The similar apps the provider answers to competitor suggestions keep the lenient parsing of the page parser and answer no similar apps for such a shelf, while the strict read is the one that records. No capture makes a store request for a shelf, and nothing is backfilled.
- `RETENTION_SHELF_DAYS` (365 by default, `0` keeps forever) prunes the reads and the rows together by the same cutoff in the daily retention job, the reads first, so a pruned page reads as not read, never as an absence.

The read:

- `GET /apps/{id}/competitors/shelf-presence` (`CompetitorShelfPresenceService`) reads the app first, then the caller's App Store competitors, each with its newest home capture, the indexed `shelfEntry` rows and the `shelfRead` rows by their store ids, the app's home storefront and the app's store id in one repeatable read transaction under row level security, so a capture that commits while the competitors, the rows and the reads are read is either wholly in it or wholly out of it: a place is never paired with the size of another capture, and a page is never counted as read by a capture that a newer one has replaced. A page in the answer is identified by the workspace's own `App` row id. A Google Play app answers 400.
- The answer is latest only: a page is read when it has a `ShelfRead` row captured at or after its newest home capture, and then `capturedOn` is that read's day, `shelfSize` its size and `position` the row listed on exactly that day; when the newest capture stored no read, the page is unread and shows Not read on its latest capture, with `capturedOn`, `shelfSize` and `position` null even though older reads or `shelfEntry` rows exist. `firstSeenOn` and `lastSeenOn` stay the page's oldest and newest `shelfEntry` days, `pagesRead` counts the pages with a `capturedOn` and `onPages` the pages with a `position`. Because the read and the rows are written by the same capture, a place never exceeds the size shown beside it.
- The wording is the same in the web card, the MCP read tool `shelf_presence` and the docs: on N of your competitors' pages; the counts cover the pages of the tracked App Store competitors, never the whole store; the place is a guide, not a ranking, shown as plain text with no grade. No history chart, no change event and no alert in this phase.

The web card:

- `ShelfPresencePanel` on the competitors page renders nothing for a Google Play app and sends no request; its sentences live in `shelf-presence.ts` beside it.
