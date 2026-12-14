import { Store } from '@prisma/client';
import { scoringProfile } from '../../../src/scoring/provenance';
import { type BenchSql, keywordId, keywordText } from './bench-sql';
import {
  groupLabel,
  isPopularityKeyword,
  keywordChunks,
} from './expected-rows';
import { type PlannedKeyword, keywordGroups } from './keyword-universe';
import type { DatasetShape } from './sizes';

export const POPULARITY_GENRE = '6000';

function statsSql(sql: BenchSql, store: Store): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  const top10 = `(SELECT jsonb_agg(jsonb_build_object(
      'storeAppId', 'bench-store-app-' || (${h(`k.id || ':' || p`)} % 5000),
      'title', 'Bench app ' || (${h(`k.id || ':' || p`)} % 5000),
      'developer', 'Bench developer ' || (${h(`k.id || ':' || p`)} % 400),
      'ratingCount', ${h(`k.id || ':c' || p`)} % 200001,
      'ratingAvg', 3 + (${h(`k.id || ':r' || p`)} % 20) / 10.0,
      'daysSinceUpdate', ${h(`k.id || ':u' || p`)} % 120,
      'daysSinceRelease', 120 + ${h(`k.id || ':l' || p`)} % 2000) ORDER BY p)
    FROM generate_series(1, 10) p)`;
  const position = `1 + ${h(`k.id || ':s'`)} % 8`;
  return `jsonb_build_object(
      'store', '${store}',
      'keywordText', k.text,
      'resultCount', 200,
      'top10', ${top10},
      'top30TitleMatchCount', ${h(`k.id || ':t' || d`)} % 30,
      'suggest', jsonb_build_object('status', 'listed', 'position', ${position}),
      'continuations', ${h(`k.id || ':n'`)} % 9,
      'signals', jsonb_build_object(
        'suggestReach', 'listed',
        'suggestPrefixLength', NULL,
        'suggestPosition', ${position},
        'serpRelevance', (${h(`k.id || ':v'`)} % 100) / 100.0,
        'medianRatingCount', ${h(`k.id || ':m'`)} % 50000,
        'flags', '[]'::jsonb,
        'officialPopularity', NULL,
        'estimatedTraffic', (${h(`k.id || ':e' || d`)} % 1000) / 10.0,
        'entryDifficulty', (${h(`k.id || ':y' || d`)} % 100) / 10.0),
      'evidence', jsonb_build_object(
        'searchResultCount', 200,
        'suggestCompleted', true,
        'suggestRequests', 3,
        'detailTargetCount', 10,
        'detailSuccessCount', 10,
        'officialPopularityUsed', false))`;
}

function metricSql(sql: BenchSql, store: Store): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  const { source, formulaVersion } = scoringProfile(store, false);
  return `INSERT INTO "KeywordMetric" ("keywordId", "date", "traffic", "difficulty", "stats", "scoringSource", "formulaVersion", "confidence", "capturedAt", "createdAt")
    SELECT k.id, '${sql.anchor}'::date - d,
      (${h(`k.id || ':traffic:' || d`)} % 101) / 10.0,
      (${h(`k.id || ':difficulty:' || d`)} % 101) / 10.0,
      ${statsSql(sql, store)},
      '${source}', '${formulaVersion}', 'MEDIUM',
      ('${sql.anchor}'::date - d)::timestamp + interval '5 hours',
      ('${sql.anchor}'::date - d)::timestamp + interval '5 hours'
    FROM unnest($1::text[], $2::text[], $3::int[]) AS k(id, text, history),
      generate_series(0, k.history, 7) d`;
}

function popularitySql(sql: BenchSql): string {
  return `INSERT INTO "SearchTermPopularity" ("country", "term", "week", "genre", "popularity", "createdAt")
    SELECT 'us', k.text, '${sql.anchor}'::date - d, '${POPULARITY_GENRE}',
      5 + abs(hashtextextended(k.id || ':pop:' || d, ${sql.seed})) % 96,
      ('${sql.anchor}'::date - d)::timestamp
    FROM unnest($1::text[], $2::text[], $3::int[]) AS k(id, text, history),
      generate_series(0, k.history, 7) d`;
}

function keywordParams(
  store: Store,
  country: string,
  chunk: PlannedKeyword[],
): unknown[] {
  return [
    chunk.map((k) => keywordId(store, country, k.phrase)),
    chunk.map((k) => keywordText(k.phrase)),
    chunk.map((k) => k.history),
  ];
}

export async function fillMetrics(
  sql: BenchSql,
  shape: DatasetShape,
): Promise<void> {
  for (const group of keywordGroups(shape)) {
    const metrics = metricSql(sql, group.store);
    for (const [index, chunk] of keywordChunks(group).entries()) {
      const label = groupLabel(group, index);
      const params = keywordParams(group.store, group.country, chunk);
      await sql.insert('KeywordMetric', label, metrics, params);
      if (isPopularityKeyword(group)) {
        await sql.insert(
          'SearchTermPopularity',
          label,
          popularitySql(sql),
          params,
        );
      }
    }
  }
}
