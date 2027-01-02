import { createHash } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  type ChangeField,
  type ChangeStoredText,
  type ChangeTextComparison,
  type ChangeTextField,
  isChangeTextField,
} from '@asobeast/shared';
import type { DetectedChange, DiffableChangeSnapshot } from './change-detector';

export type ListingTextSnapshot = Pick<DiffableChangeSnapshot, ChangeTextField>;

export interface ChangeFieldTexts {
  before: string | null;
  after: string | null;
}

export type ChangeTextsMap = ReadonlyMap<ChangeField, ChangeFieldTexts>;

export interface DistinctListingText {
  field: ChangeTextField;
  text: string;
  hash: string;
}

export interface WriteEventsScope {
  country?: string | null;
  localization?: string | null;
  capturedAt?: Date;
}

export type ListingTextWriter = Pick<
  Prisma.TransactionClient,
  'listingText' | 'changeEvent'
>;

export const EMPTY_CHANGE_TEXTS: ChangeTextsMap = new Map();

export const CHANGE_TEXT_SELECT = {
  id: true,
  field: true,
  beforeText: { select: { text: true } },
  afterText: { select: { text: true } },
} as const;

export interface StoredChangeTextRow {
  id: string;
  field: string;
  beforeText: { text: string } | null;
  afterText: { text: string } | null;
}

export function toChangeTextComparison(
  eventId: string,
  event: StoredChangeTextRow | null,
): ChangeTextComparison {
  if (!event) {
    throw new NotFoundException(`Change event ${eventId} not found`);
  }
  if (!isChangeTextField(event.field)) {
    throw new NotFoundException(`Change event ${eventId} has no stored text`);
  }
  if (!event.afterText) {
    throw new NotFoundException(
      `Stored text is not available for change event ${eventId}`,
    );
  }
  return {
    eventId: event.id,
    field: event.field,
    before: event.beforeText?.text ?? null,
    after: event.afterText.text,
  };
}

export function textHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function storedTextOf(
  beforeTextId: string | null | undefined,
  afterTextId: string | null | undefined,
): ChangeStoredText | undefined {
  if (!afterTextId) {
    return undefined;
  }
  return beforeTextId ? 'both' : 'after';
}

export function textFieldChanges(
  prev: ListingTextSnapshot | null,
  next: ListingTextSnapshot,
  changes: readonly DetectedChange[],
): ChangeTextsMap {
  const texts = new Map<ChangeField, ChangeFieldTexts>();
  for (const change of changes) {
    if (!isChangeTextField(change.field)) {
      continue;
    }
    texts.set(change.field, {
      before: prev ? prev[change.field] : null,
      after: next[change.field],
    });
  }
  return texts;
}

export function distinctListingTexts(
  texts: ChangeTextsMap,
): DistinctListingText[] {
  const seen = new Set<string>();
  const distinct: DistinctListingText[] = [];
  const add = (field: ChangeTextField, text: string | null) => {
    if (text === null) {
      return;
    }
    const key = textKey(field, text);
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    distinct.push({ field, text, hash: textHash(text) });
  };
  for (const [field, value] of texts) {
    if (!isChangeTextField(field)) {
      continue;
    }
    add(field, value.before);
    add(field, value.after);
  }
  return distinct;
}

export function textPointersOf(
  field: ChangeField,
  texts: ChangeTextsMap,
  ids: ReadonlyMap<string, string>,
): { beforeTextId?: string; afterTextId?: string } {
  if (!isChangeTextField(field)) {
    return {};
  }
  const pair = texts.get(field);
  if (!pair) {
    return {};
  }
  const beforeTextId =
    pair.before !== null ? ids.get(textKey(field, pair.before)) : undefined;
  const afterTextId =
    pair.after !== null ? ids.get(textKey(field, pair.after)) : undefined;
  return {
    ...(beforeTextId ? { beforeTextId } : {}),
    ...(afterTextId ? { afterTextId } : {}),
  };
}

export async function storeListingTexts(
  tx: Pick<Prisma.TransactionClient, 'listingText'>,
  appId: string,
  texts: ChangeTextsMap,
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const { field, text, hash } of distinctListingTexts(texts)) {
    const row = await tx.listingText.upsert({
      where: {
        appId_field_hash: {
          appId,
          field,
          hash,
        },
      },
      create: {
        appId,
        field,
        text,
        hash,
      },
      update: {},
      select: { id: true },
    });
    ids.set(textKey(field, text), row.id);
  }
  return ids;
}

export async function writeChangeEvents(
  tx: ListingTextWriter,
  appId: string,
  changes: readonly DetectedChange[],
  options: {
    texts: ChangeTextsMap;
    scope?: WriteEventsScope;
  },
): Promise<void> {
  if (changes.length === 0) {
    return;
  }
  const { texts, scope = {} } = options;
  const ids = await storeListingTexts(tx, appId, texts);
  const data: Prisma.ChangeEventCreateManyInput[] = changes.map((change) =>
    eventData(appId, change, textPointersOf(change.field, texts, ids), scope),
  );
  await tx.changeEvent.createMany({ data });
}

function eventData(
  appId: string,
  { detail, ...change }: DetectedChange,
  pointers: { beforeTextId?: string; afterTextId?: string },
  scope: WriteEventsScope,
): Prisma.ChangeEventCreateManyInput {
  return {
    appId,
    ...change,
    ...pointers,
    ...(detail ? { detail: detail as unknown as Prisma.InputJsonValue } : {}),
    ...(scope.country !== undefined ? { country: scope.country } : {}),
    ...(scope.localization !== undefined
      ? { localization: scope.localization }
      : {}),
    ...(scope.capturedAt ? { capturedAt: scope.capturedAt } : {}),
  };
}

function textKey(field: ChangeTextField, text: string): string {
  return `${field}\0${text}`;
}
