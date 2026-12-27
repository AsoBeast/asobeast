import { Logger } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { DetectedTimeZones } from './detected-time-zones.service';

describe('DetectedTimeZones', () => {
  const updateMany = jest.fn();
  const zones = new DetectedTimeZones({
    user: { updateMany },
  } as unknown as PrismaService);

  beforeEach(() => updateMany.mockReset().mockResolvedValue({ count: 1 }));

  it.each([null, 'Asia/Tokyo'])(
    'replaces %s only while the row still holds it',
    async (detectedTimeZone) => {
      await zones.remember({ id: 'usr_1', detectedTimeZone }, 'Europe/Warsaw');

      expect(updateMany).toHaveBeenCalledTimes(1);
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: 'usr_1', detectedTimeZone },
        data: { detectedTimeZone: 'Europe/Warsaw' },
      });
    },
  );

  it.each([null, 'Europe/Warsaw'])(
    'writes nothing when the browser reports %s',
    async (zone) => {
      await zones.remember(
        { id: 'usr_1', detectedTimeZone: 'Europe/Warsaw' },
        zone,
      );

      expect(updateMany).not.toHaveBeenCalled();
    },
  );

  it('logs a write that failed and carries on', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    updateMany.mockRejectedValue(new Error('database busy'));

    await expect(
      zones.remember({ id: 'usr_1', detectedTimeZone: null }, 'UTC'),
    ).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
