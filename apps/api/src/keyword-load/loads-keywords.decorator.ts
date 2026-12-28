import { SetMetadata } from '@nestjs/common';

export const LOADS_KEYWORDS_KEY = 'keywords:load';

export type AppNamedIn = 'path' | 'query';

export const LoadsKeywords = (appNamedIn: AppNamedIn = 'path') =>
  SetMetadata(LOADS_KEYWORDS_KEY, appNamedIn);
