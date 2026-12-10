import { isChangeField } from '@asobeast/shared';
import { listingMarket, MARKET_EVENTS } from '../apps/listing';
import { PrismaService } from '../prisma/prisma.service';
import type { ActionChangeEvent } from './action-context';

export interface ChangeEventRow {
  appId: string;
  field: string;
  country: string | null;
  capturedAt: Date;
}

export function loadChangeEventRows(
  prisma: PrismaService,
  appIds: readonly string[],
  from: Date,
): Promise<ChangeEventRow[]> {
  return prisma.changeEvent.findMany({
    where: {
      appId: { in: [...appIds] },
      ...MARKET_EVENTS,
      capturedAt: { gte: from },
    },
    select: { appId: true, field: true, country: true, capturedAt: true },
    orderBy: { capturedAt: 'asc' },
  });
}

export function changeEventsOf(
  rows: readonly ChangeEventRow[],
  home: string,
): ActionChangeEvent[] {
  return rows.flatMap((row) =>
    isChangeField(row.field)
      ? [
          {
            field: row.field,
            country: listingMarket(home, row.country),
            capturedAt: row.capturedAt,
          },
        ]
      : [],
  );
}
