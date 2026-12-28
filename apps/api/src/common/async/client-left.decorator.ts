import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Response } from 'express';
import { settledSignal } from './settled-signal';

export const ClientLeft = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AbortSignal =>
    settledSignal(context.switchToHttp().getResponse<Response>()),
);
