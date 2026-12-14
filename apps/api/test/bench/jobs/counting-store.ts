import { createHash } from 'node:crypto';
import { Store } from '@prisma/client';
import type {
  SearchItem,
  StoreProvider,
} from '../../../src/store-providers/types';
import { type Placement, type Placements, placementKey } from './placements';

export interface StoreCallCount {
  store: Store;
  method: string;
  calls: number;
}

const POOL_SIZE = 5000;
const DEVELOPERS = 400;

export interface BenchSearch {
  store: Store;
  term: string;
  country: string;
  depth: number;
}

function poolNumber(term: string, position: number): number {
  const digest = createHash('sha1').update(`${term}:${position}`).digest();
  return digest.readUInt32BE(0) % POOL_SIZE;
}

function poolId(store: Store, n: number): string {
  return store === Store.APP_STORE
    ? `bench-store-app-${n}`
    : `com.bench.pool${n}`;
}

function poolItem(store: Store, term: string, position: number): SearchItem {
  const n = poolNumber(term, position);
  const storeAppId = poolId(store, n);
  return {
    storeAppId,
    title: `Bench app ${storeAppId}`,
    developer: `Bench developer ${n % DEVELOPERS}`,
    ratingAvg: 3 + (n % 20) / 10,
    ratingCount: n * 7,
  };
}

function placedSlots(placed: Placement[], depth: number): Map<number, string> {
  const slots = new Map<number, string>();
  const ordered = [...placed].sort(
    (a, b) =>
      a.position - b.position || a.storeAppId.localeCompare(b.storeAppId),
  );
  for (const { storeAppId, position } of ordered) {
    let slot = Math.max(1, position);
    while (slots.has(slot)) slot += 1;
    if (slot <= depth) slots.set(slot, storeAppId);
  }
  return slots;
}

export function benchSearchResults(
  { store, term, country, depth }: BenchSearch,
  placed: Placement[],
): SearchItem[] {
  const slots = placedSlots(placed, depth);
  const taken = new Set(slots.values());
  const items: SearchItem[] = [];
  for (let position = 1; position <= depth; position += 1) {
    const own = slots.get(position);
    if (own) {
      items.push({ storeAppId: own, title: `Bench app ${own}` });
      continue;
    }
    let salt = 0;
    let item = poolItem(store, `${country}:${term}`, position);
    while (taken.has(item.storeAppId)) {
      salt += 1;
      item = poolItem(store, `${country}:${term}:${salt}`, position);
    }
    taken.add(item.storeAppId);
    items.push(item);
  }
  return items;
}

export class CountingStoreRegistry {
  private readonly calls = new Map<string, StoreCallCount>();

  constructor(private readonly placements: Placements) {}

  get(store: Store): StoreProvider {
    const count = (method: string) => {
      const key = `${store}:${method}`;
      const seen = this.calls.get(key) ?? { store, method, calls: 0 };
      this.calls.set(key, { ...seen, calls: seen.calls + 1 });
    };
    const refuse = (method: string) => () => {
      count(method);
      return Promise.reject(new Error(`bench store: ${method} is not served`));
    };
    return {
      store,
      search: (term, country, depth) => {
        count('search');
        const placed =
          this.placements.get(placementKey(store, country, term)) ?? [];
        return Promise.resolve(
          benchSearchResults({ store, term, country, depth }, placed),
        );
      },
      getApp: refuse('getApp'),
      suggest: refuse('suggest'),
      similar: refuse('similar'),
      topCharts: refuse('topCharts'),
      reviews: refuse('reviews'),
      availability: refuse('availability'),
      developerApps: refuse('developerApps'),
    };
  }

  counts(): StoreCallCount[] {
    return [...this.calls.values()];
  }

  reset(): void {
    this.calls.clear();
  }
}
