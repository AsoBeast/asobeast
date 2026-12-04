import type { Locale } from '@asobeast/shared';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { localeOf, signUpLocale } from './request-locale';

export const RequestLocale = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Locale => localeOf(context),
);

export const SignUpLocale = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Locale | null =>
    signUpLocale(context.switchToHttp().getRequest<Request>()),
);
