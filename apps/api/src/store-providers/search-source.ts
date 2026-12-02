import { Store } from '@prisma/client';

export const SEARCH_REVISION = {
  APP_STORE: 1,
  GOOGLE_PLAY: 1,
} as const satisfies Record<Store, number>;

export type SearchEgress = 'direct' | 'proxy';

export const searchSource = (store: Store, egress: SearchEgress): string =>
  `${store.toLowerCase()}:${SEARCH_REVISION[store]}:${egress}`;
