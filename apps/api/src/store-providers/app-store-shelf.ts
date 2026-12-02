import { Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { resolvedArtworkUrl } from './app-store-artwork';
import {
  PageSimilarItem,
  parseSimilarItems,
  readSimilarShelfDocument,
} from './app-store-page';
import { NormalizedShelf, SearchItem, ShelfItem } from './types';

export function pageShelfOf(
  storeAppId: string,
  document: cheerio.CheerioAPI,
  logger: Logger,
): NormalizedShelf | undefined {
  try {
    const shelf = readSimilarShelfDocument(document);
    if (shelf.kind === 'absent') {
      logger.warn(
        `similar shelf unavailable for ${storeAppId}: page carries no similar shelf`,
      );
      return undefined;
    }
    return { shelf: shelf.shelf, items: shelf.items.map(similarShelfItemOf) };
  } catch (error) {
    logger.warn(
      `similar shelf unavailable for ${storeAppId}: ${messageOf(error)}`,
    );
    return undefined;
  }
}

export function similarOf(html: string): SearchItem[] {
  return parseSimilarItems(html).map(similarItemOf);
}

function similarShelfItemOf(item: PageSimilarItem): ShelfItem {
  return {
    storeAppId: item.adamId,
    title: item.title,
    ...(item.developer !== null ? { developer: item.developer } : {}),
    ...(item.iconTemplate !== null
      ? { iconUrl: resolvedArtworkUrl(item.iconTemplate) }
      : {}),
  };
}

function similarItemOf(item: PageSimilarItem): SearchItem {
  return {
    storeAppId: item.adamId,
    title: item.title,
    ...(item.developer !== null ? { developer: item.developer } : {}),
    ...(item.subtitle !== null ? { listingText: item.subtitle } : {}),
    ...(item.iconTemplate !== null
      ? { iconUrl: resolvedArtworkUrl(item.iconTemplate) }
      : {}),
    ...(item.rating !== null ? { ratingAvg: item.rating } : {}),
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
