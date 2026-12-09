"use client";

import { useDeferredValue } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useQueryState } from "nuqs";
import type { ListingMarket } from "@asobeast/shared";
import {
  isRefreshable,
  keywordScope,
  offersMarkets,
  queryMarket,
  resolveMarket,
} from "@/lib/market";
import { appDetailOptions, listingMarketsOptions } from "@/lib/queries";
import { localizationParser, marketParser } from "@/lib/search-params";
import { useCachedQueryData } from "@/lib/use-cached-query-data";

export interface SelectedMarket {
  market: string;
  scope: string | undefined;
  home: string;
  defaultLocalization: string | null;
  markets: ListingMarket[];
  select: (market: string | null) => void;
}

export function useMarket(id: string): SelectedMarket {
  const { data: app } = useSuspenseQuery(appDetailOptions(id));
  const { data: markets } = useSuspenseQuery(listingMarketsOptions(id));
  const [requested, setRequested] = useQueryState("market", marketParser);
  const [, setLocalization] = useQueryState("localization", localizationParser);
  return {
    market: resolveMarket(requested, markets, app.country),
    scope: keywordScope(requested, markets),
    home: app.country,
    defaultLocalization: app.defaultLocalization ?? null,
    markets,
    select: (next) => {
      void setRequested(next);
      void setLocalization(null);
    },
  };
}

export interface KeywordScope {
  country: string | undefined;
  home: string;
  switchable: boolean;
}

export function useKeywordScope(id: string): KeywordScope {
  const { scope, home, markets } = useMarket(id);
  return {
    country: useDeferredValue(scope),
    home,
    switchable: offersMarkets(markets),
  };
}

export interface CachedMarket {
  market: string | undefined;
  refreshable: boolean;
}

export function useCachedMarket(id: string): CachedMarket {
  const app = useCachedQueryData(appDetailOptions(id).queryKey);
  const markets = useCachedQueryData(listingMarketsOptions(id).queryKey);
  const [requested] = useQueryState("market", marketParser);
  if (app === undefined || markets === undefined) {
    return { market: undefined, refreshable: true };
  }
  const market = resolveMarket(requested, markets, app.country);
  return {
    market: queryMarket(market, app.country),
    refreshable: isRefreshable(markets, market),
  };
}
