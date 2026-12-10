import { Store } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { SearchSourceEpochRow } from '../store-index/search-source-epochs';
import { searchRevisionOf } from '../store-providers/search-source';

export function revisionChanges(
  epochs: readonly SearchSourceEpochRow[],
): Map<Store, Date[]> {
  const changes = new Map<Store, Date[]>();
  const previous = new Map<Store, number | null>();
  for (const { store, source, firstSeenAt } of epochs) {
    const revision = searchRevisionOf(source);
    if (previous.has(store) && previous.get(store) !== revision) {
      changes.set(store, [...(changes.get(store) ?? []), firstSeenAt]);
    }
    previous.set(store, revision);
  }
  return changes;
}

export async function loadRevisionChanges(
  prisma: Pick<PrismaService, 'searchSourceEpoch'>,
): Promise<Map<Store, Date[]>> {
  const epochs = await prisma.searchSourceEpoch.findMany({
    orderBy: [{ store: 'asc' }, { firstSeenAt: 'asc' }],
  });
  return revisionChanges(epochs);
}
