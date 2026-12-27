import { SetMetadata } from '@nestjs/common';

export const LOADS_KEYWORDS_KEY = 'keywords:load';

export const LoadsKeywords = () => SetMetadata(LOADS_KEYWORDS_KEY, true);
