import { BadRequestException } from '@nestjs/common';
import { DAY_MS } from './days';

export const assertRange = (from: Date, to: Date, maxDays: number): void => {
  if (to.getTime() - from.getTime() > maxDays * DAY_MS) {
    throw new BadRequestException(`Range must not exceed ${maxDays} days`);
  }
};
