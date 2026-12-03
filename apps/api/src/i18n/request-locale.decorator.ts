import type { Locale } from '@asobeast/shared';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { localeOf } from './request-locale';

export const RequestLocale = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Locale => localeOf(context),
);
