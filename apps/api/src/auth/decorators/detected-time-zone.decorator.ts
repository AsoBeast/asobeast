import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../auth.types';
import { detectedTimeZone } from '../detected-time-zone';

export const DetectedTimeZone = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | null =>
    detectedTimeZone(
      context.switchToHttp().getRequest<Request & AuthenticatedRequest>(),
    ),
);
