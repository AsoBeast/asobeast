import type { Store } from '@prisma/client';
import type { Client } from 'pg';
import { rankBaseSql } from '../dataset/fill-rankings';

export interface Placement {
  storeAppId: string;
  position: number;
}

export type Placements = Map<string, Placement[]>;

export function placementKey(
  store: Store,
  country: string,
  term: string,
): string {
  return `${store}:${country}:${term}`;
}

interface PlacementRow {
  store: Store;
  country: string;
  text: string;
  storeAppId: string;
  position: number;
}

export async function loadPlacements(
  observer: Client,
  keywordIds: string[],
  seed: number,
): Promise<Placements> {
  const { rows } = await observer.query<PlacementRow>(
    `SELECT DISTINCT k.store, k.country, k.text, a."storeAppId",
       ${rankBaseSql('k.id', 'a.id', seed)}::int AS position
     FROM "Keyword" k
     JOIN "TrackedKeyword" t ON t."keywordId" = k.id
     JOIN "App" a ON a.id = t."appId" OR a."primaryAppId" = t."appId"
     WHERE k.id = ANY($1::text[]) AND a.store = k.store`,
    [keywordIds],
  );
  const placements: Placements = new Map();
  for (const row of rows) {
    const key = placementKey(row.store, row.country, row.text);
    const placed = placements.get(key) ?? [];
    placed.push({ storeAppId: row.storeAppId, position: row.position });
    placements.set(key, placed);
  }
  return placements;
}
