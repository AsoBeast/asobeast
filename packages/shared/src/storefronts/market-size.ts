import type { Store } from '../index';
import { MARKET_SIZE_DATA } from './market-size-data';

export const MARKET_SIZE: Record<
  Store,
  Readonly<Record<string, number>>
> = MARKET_SIZE_DATA.factors;

export const MARKET_SIZE_CAPTURED: Readonly<{
  option: string;
  mobileSharePeriod: Readonly<{ from: string; to: string }> | null;
  retrievedOn: string;
}> = MARKET_SIZE_DATA.captured;

export function marketSize(store: Store, country: string): number | null {
  const factors = MARKET_SIZE[store];
  return Object.hasOwn(factors, country) ? factors[country] : null;
}
