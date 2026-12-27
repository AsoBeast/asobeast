import { Injectable, Logger } from '@nestjs/common';
import type { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DetectedTimeZones {
  private readonly logger = new Logger(DetectedTimeZones.name);

  constructor(private readonly prisma: PrismaService) {}

  async remember(
    { id, detectedTimeZone }: Pick<User, 'id' | 'detectedTimeZone'>,
    zone: string | null,
  ): Promise<void> {
    if (zone === null || zone === detectedTimeZone) return;
    try {
      await this.prisma.user.updateMany({
        where: { id, detectedTimeZone },
        data: { detectedTimeZone: zone },
      });
    } catch (error) {
      this.logger.warn('the detected time zone was not stored', error);
    }
  }
}
