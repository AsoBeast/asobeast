import { Store } from '@prisma/client';
import type { MetadataField } from '@asobeast/shared';

export const STRONG_FIELDS: Record<Store, readonly MetadataField[]> = {
  APP_STORE: ['title', 'subtitle'],
  GOOGLE_PLAY: ['title', 'shortDescription'],
};
