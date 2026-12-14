import { type BenchSql, appId, keywordId } from './bench-sql';
import { trackedPhrases, trackingWindows } from './keyword-universe';
import type { DatasetShape } from './sizes';

export function rankBaseSql(
  keyword: string,
  app: string,
  seed: number,
): string {
  return `(1 + abs(hashtextextended(${keyword} || ':' || ${app}, ${seed})) % 180)`;
}

function rankingSql(sql: BenchSql): string {
  const h = (text: string) => `abs(hashtextextended(${text}, ${sql.seed}))`;
  const daily = h(`k.id || ':' || $1 || ':' || d`);
  return `INSERT INTO "KeywordRanking" ("appId", "workspaceId", "keywordId", "date", "position", "depth", "resultCount", "createdAt")
    SELECT $1, $2, k.id, '${sql.anchor}'::date - d,
      CASE
        WHEN ${h('k.id')} % 100 = 0 THEN NULL
        WHEN ${h(`k.id || ':' || $1`)} % 100 < 18 THEN NULL
        WHEN ${daily} % 100 < 6 THEN NULL
        ELSE greatest(1, least(200, ${rankBaseSql('k.id', '$1', sql.seed)} + (${daily} % 11) - 5))
      END,
      200,
      CASE WHEN ${h('k.id')} % 100 = 0 THEN 0 ELSE 200 END,
      ('${sql.anchor}'::date - d)::timestamp + interval '4 hours'
    FROM unnest($3::text[]) AS k(id), generate_series(0, $4::int) d
    WHERE d % 23 <> 11`;
}

export async function fillRankings(
  sql: BenchSql,
  shape: DatasetShape,
): Promise<void> {
  const statement = rankingSql(sql);
  for (const window of trackingWindows(shape)) {
    const ids = trackedPhrases(window, window.primary.keywordsPerMarket).map(
      (phrase) => keywordId(window.primary.store, window.market, phrase),
    );
    await sql.insert(
      'KeywordRanking',
      `${window.recorder}:${window.market}`,
      statement,
      [
        appId(window.recorder),
        window.workspaceId,
        ids,
        window.primary.historyDays,
      ],
    );
  }
}
