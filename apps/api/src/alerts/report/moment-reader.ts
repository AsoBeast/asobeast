import type { ClockFormat } from '@asobeast/shared';

export interface MomentReader {
  timeZone: string;
  clock: ClockFormat;
}

export const UTC_READER: MomentReader = { timeZone: 'UTC', clock: '24h' };
