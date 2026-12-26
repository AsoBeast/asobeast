import { Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import { storedClockFormat, storedTimeZone } from '../auth/time-preferences';
import { PrismaService } from '../prisma/prisma.service';
import { UTC_READER, type MomentReader } from './report/moment-reader';

type TimeSettings = Pick<User, 'timeZone' | 'clockFormat' | 'detectedTimeZone'>;

export function readerOf(member: TimeSettings | null): MomentReader {
  if (!member) return UTC_READER;
  return {
    timeZone:
      storedTimeZone(member.timeZone) ??
      storedTimeZone(member.detectedTimeZone) ??
      UTC_READER.timeZone,
    clock: storedClockFormat(member.clockFormat) ?? UTC_READER.clock,
  };
}

@Injectable()
export class AlertMailReader {
  constructor(private readonly prisma: PrismaService) {}

  async readerFor(address: string): Promise<MomentReader> {
    return readerOf(
      await this.prisma.user.findFirst({
        where: { email: address.trim().toLowerCase() },
        select: { timeZone: true, clockFormat: true, detectedTimeZone: true },
      }),
    );
  }
}
