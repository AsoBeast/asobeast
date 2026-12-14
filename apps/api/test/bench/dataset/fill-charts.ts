import { Store } from '@prisma/client';
import { chartGenresOf, defaultChartDevice } from '@asobeast/shared';
import type { BenchSql } from './bench-sql';
import { CHART_DAYS, CHART_ENTRIES, chartCount } from './expected-rows';
import { CATEGORY_RANK_COLLECTIONS } from './fill-ranks';
import { SERP_POOL_SIZE, poolIdSql } from './fill-serp';
import type { DatasetShape } from './sizes';

interface ChartKey {
  id: string;
  store: Store;
  country: string;
  collection: string;
  genre: string;
  device: string;
}

export function chartKeys(shape: DatasetShape): ChartKey[] {
  if (!shape.globals) return [];
  const keys = [Store.APP_STORE, Store.GOOGLE_PLAY].flatMap((store) =>
    shape.chartCountries.flatMap((country) =>
      CATEGORY_RANK_COLLECTIONS.flatMap((collection) =>
        chartGenresOf(store)
          .slice(0, shape.chartGenres)
          .map(({ id: genre }) => ({
            id: `chart-${store.toLowerCase()}-${country}-${collection}-${genre}`,
            store,
            country,
            collection,
            genre,
            device: defaultChartDevice(store),
          })),
      ),
    ),
  );
  if (keys.length !== chartCount(shape))
    throw new Error('chart keys disagree with the plan');
  return keys;
}

export async function fillCharts(
  sql: BenchSql,
  shape: DatasetShape,
): Promise<void> {
  const keys = chartKeys(shape);
  if (keys.length === 0) return;
  await sql.insert(
    'ChartCapture',
    'captures',
    `INSERT INTO "ChartCapture" ("id", "store", "country", "collection", "genre", "device", "date", "depth", "capturedAt")
     SELECT k.id || '-' || d, k.store::"Store", k.country, k.collection, k.genre, k.device,
       '${sql.anchor}'::date - d, ${CHART_ENTRIES}, ('${sql.anchor}'::date - d)::timestamp + interval '2 hours'
     FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[]) AS k(id, store, country, collection, genre, device),
       generate_series(0, ${CHART_DAYS - 1}) d`,
    [
      keys.map((k) => k.id),
      keys.map((k) => k.store),
      keys.map((k) => k.country),
      keys.map((k) => k.collection),
      keys.map((k) => k.genre),
      keys.map((k) => k.device),
    ],
  );
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  for (const key of keys) {
    await sql.insert(
      'ChartEntry',
      key.id,
      `INSERT INTO "ChartEntry" ("captureId", "position", "storeAppId", "title", "developer", "iconUrl", "genreId", "free")
       SELECT $1 || '-' || d, p, a.app, 'Bench app ' || a.app, 'Bench developer ' || ${h('a.app')} % 400,
         'https://bench.invalid/' || a.app || '.png', $2, $3 <> 'grossing'
       FROM generate_series(0, ${CHART_DAYS - 1}) d, generate_series(1, ${CHART_ENTRIES}) p,
         LATERAL (SELECT ${poolIdSql(key.store, `(${h(`$1 || ':' || (d / 3)`)} + p * 47) % ${SERP_POOL_SIZE}`)} AS app) a`,
      [key.id, key.genre, key.collection],
    );
  }
}
