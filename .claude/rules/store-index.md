---
paths:
  - "apps/api/src/store-index/**"
  - "apps/api/src/store-providers/search-source.ts"
  - "apps/api/src/store-providers/app-store.provider.ts"
  - "apps/api/src/store-providers/google-play.provider.ts"
  - "apps/api/src/rankings/serp-capture.ts"
  - "apps/api/src/rankings/top-ten.ts"
---

# Store index rules

## Domain rule 28: The store index is scored once a night from stored search results, never across a search source change, and nothing shows it yet

The rows:

- `StoreIndexDay` (shared, no policy, `@@id([store, country, day, method])`, never pruned) holds one row per store, country, closed UTC day and method. Only `StoreIndexService.recordClosedDays` writes it, through `createMany` with `skipDuplicates`, so a stored day is final; a new method is a new series beside the old one. No route, MCP tool or web code reads it until step 3 of #874 sets thresholds from it.
- `SearchSourceEpoch` (shared, no policy) records when a start of the API first ran a store with a given `searchSource(store, egress)`; only `SearchSourceEpochs.record` writes it, at boot and before each run; a failure never fails the boot, and the next record dates the change to that boot.

The method (`store-index/store-index-method.ts`, named by `STORE_INDEX_METHOD`):

- Per keyword, `rankBiasedDistance` of the deduplicated top 10 (`position <= SERP_DEPTH`, the bound of `TOP_TEN_ROWS`, read by `loadTopTens` (`rankings/top-ten.ts`) as one aggregated row per keyword and day) on the day and the day before, persistence 0.9; a list under `MIN_LIST_LENGTH` is not scored. Only the top 10 is read, so capture depth and rank depth never matter.
- A keyword's baseline is its own distances on the pair days of the previous `BASELINE_DAYS`, at least `MIN_BASELINE_DAYS`; it moved when its distance exceeds its own P90 by `MOVED_MARGIN`. `value` is the percentage that moved; `leadingAppShare` and `valueWithoutLeadingApp` keep one app's own fall from reading as a wave.
- A pair day that straddles a search source epoch is never scored and never enters a baseline; its row is `'source-change'` with `sourceShift`, the share moved against the old baselines. A keyword with `MIN_BASELINE_DAYS` distances inside the day's epoch uses only those; otherwise it uses its whole window across epochs and the row counts it in `inherited`.
- A day is otherwise skipped, keeping its counts and raw figures and no index figure, when fewer than `MIN_COVERAGE` of the keywords checked on both earlier days were checked (`'partial'`), or when fewer than `MIN_BASELINED_KEYWORDS` keywords have a baseline (`'thin'`).
- Changing any number of the method changes `STORE_INDEX_METHOD`.

The schedule:

- `CRON_STORE_INDEX` (default 00:30 UTC, empty removes it) queues `JOBS.STORE_INDEX` on the pipeline queue; the job scores the closed days of the last `CATCH_UP_DAYS` that have no row, never today and never a day before the store's first epoch. It reads only shared tables and calls no store.

Search sources:

- Any change to what a store search answers or the order it answers in bumps that store's `SEARCH_REVISION` (`store-providers/search-source.ts`) in the same commit: the provider's `search`, `SerpCapture.search` and its recheck, the scraper version, a switch of the App Store search source, Google Play paging. Forgetting it lets one night compare two different searches as if the store had moved. A bump also holds the Action Center's position comparing rules for each rule's own window (`SEARCH_CHANGE_WINDOWS`, domain rule 12); an egress change never counts.
