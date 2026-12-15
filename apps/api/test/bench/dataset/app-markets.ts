import { Store } from '@prisma/client';
import { appId } from './bench-sql';
import { competitorKeys } from './keyword-universe';
import type { WorkspaceShape } from './sizes';

export interface AppMarket {
  id: string;
  primaryId: string;
  store: Store;
  market: string;
  storedCountry: string | null;
  historyDays: number;
  primary: boolean;
}

export const APP_MARKETS_FROM = `unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::int[], $7::bool[])
  AS a(id, primary_id, store, market, stored_country, history, is_primary)`;

export function appMarkets(workspace: WorkspaceShape): AppMarket[] {
  return workspace.apps.flatMap((app) =>
    [app.key, ...competitorKeys(app)].flatMap((key) =>
      app.markets.map((market, index) => ({
        id: appId(key),
        primaryId: appId(app.key),
        store: app.store,
        market,
        storedCountry: index === 0 ? null : market,
        historyDays: app.historyDays,
        primary: key === app.key,
      })),
    ),
  );
}

export function appMarketParams(list: AppMarket[]): unknown[] {
  return [
    list.map((a) => a.id),
    list.map((a) => a.primaryId),
    list.map((a) => a.store),
    list.map((a) => a.market),
    list.map((a) => a.storedCountry),
    list.map((a) => a.historyDays),
    list.map((a) => a.primary),
  ];
}
