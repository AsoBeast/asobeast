import { NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { DetectedChange } from './change-detector';
import {
  type ChangeTextsMap,
  type ListingTextSnapshot,
  distinctListingTexts,
  storedTextOf,
  storeListingTexts,
  textFieldChanges,
  textHash,
  textPointersOf,
  toChangeTextComparison,
  writeChangeEvents,
} from './listing-texts';

function makeSnapshot(
  overrides: Partial<ListingTextSnapshot> = {},
): ListingTextSnapshot {
  return {
    summary: 'Short text',
    description: 'Long description',
    ...overrides,
  };
}

describe('textHash', () => {
  it('computes the SHA-256 hex digest of UTF-8 text', () => {
    const sample = 'Привет, мир! 🚀';
    const expected = createHash('sha256').update(sample, 'utf8').digest('hex');

    expect(textHash(sample)).toBe(expected);
    expect(textHash(sample)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('hashes an empty string distinctly from null absence', () => {
    expect(textHash('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });
});

describe('storedTextOf', () => {
  it('returns both when before and after pointers are present', () => {
    expect(storedTextOf('lt_before', 'lt_after')).toBe('both');
  });

  it('returns after when only the after pointer is present', () => {
    expect(storedTextOf(null, 'lt_after')).toBe('after');
  });

  it('returns undefined when after pointer is missing or both are missing', () => {
    expect(storedTextOf(null, null)).toBeUndefined();
    expect(storedTextOf('lt_before', null)).toBeUndefined();
    expect(storedTextOf(undefined, undefined)).toBeUndefined();
  });
});

describe('textFieldChanges', () => {
  it('extracts full before and after text for summary and description changes', () => {
    const prev = makeSnapshot({
      summary: 'Old short',
      description: 'Old long body',
    });
    const next = makeSnapshot({
      summary: 'New short',
      description: 'New long body',
    });
    const changes: DetectedChange[] = [
      { field: 'title', before: 'A', after: 'B' },
      { field: 'summary', before: '9', after: '9' },
      { field: 'description', before: '12', after: '13' },
      { field: 'version', before: '1.0', after: '1.1' },
    ];

    const texts = textFieldChanges(prev, next, changes);

    expect([...texts.entries()]).toEqual([
      ['summary', { before: 'Old short', after: 'New short' }],
      ['description', { before: 'Old long body', after: 'New long body' }],
    ]);
  });

  it('keeps null when the before or after side is absent and preserves empty strings', () => {
    const prev = makeSnapshot({ summary: null, description: '' });
    const next = makeSnapshot({ summary: 'First short', description: 'Body' });
    const changes: DetectedChange[] = [
      { field: 'summary', before: null, after: '11' },
      { field: 'description', before: '0', after: '4' },
    ];

    const texts = textFieldChanges(prev, next, changes);

    expect(texts.get('summary')).toEqual({
      before: null,
      after: 'First short',
    });
    expect(texts.get('description')).toEqual({
      before: '',
      after: 'Body',
    });
  });

  it('handles a null previous snapshot with null before values', () => {
    const next = makeSnapshot({ summary: 'Added', description: 'Full body' });
    const changes: DetectedChange[] = [
      { field: 'summary', before: null, after: '5' },
    ];

    const texts = textFieldChanges(null, next, changes);

    expect(texts.get('summary')).toEqual({ before: null, after: 'Added' });
  });
});

describe('distinctListingTexts', () => {
  it('returns one entry per distinct non-null field and text pair', () => {
    const texts: ChangeTextsMap = new Map([
      ['summary', { before: null, after: 'Shared' }],
      ['description', { before: 'Shared', after: 'Shared' }],
    ]);

    expect(distinctListingTexts(texts)).toEqual([
      { field: 'summary', text: 'Shared', hash: textHash('Shared') },
      {
        field: 'description',
        text: 'Shared',
        hash: textHash('Shared'),
      },
    ]);
  });

  it('keeps an empty string text and skips null sides', () => {
    const texts: ChangeTextsMap = new Map([
      ['summary', { before: '', after: null }],
    ]);

    expect(distinctListingTexts(texts)).toEqual([
      { field: 'summary', text: '', hash: textHash('') },
    ]);
  });
});

describe('textPointersOf', () => {
  it('returns pointers only for text fields present in the stored map', () => {
    const texts: ChangeTextsMap = new Map([
      ['summary', { before: null, after: 'Short' }],
      ['description', { before: 'Old', after: 'New' }],
    ]);
    const ids = new Map([
      ['summary\0Short', 'lt_s2'],
      ['description\0Old', 'lt_d1'],
      ['description\0New', 'lt_d2'],
    ]);

    expect(textPointersOf('summary', texts, ids)).toEqual({
      afterTextId: 'lt_s2',
    });
    expect(textPointersOf('description', texts, ids)).toEqual({
      beforeTextId: 'lt_d1',
      afterTextId: 'lt_d2',
    });
    expect(textPointersOf('title', texts, ids)).toEqual({});
  });
});

describe('storeListingTexts and writeChangeEvents', () => {
  it('upserts each distinct text once with empty update and links pointers on events', async () => {
    const upsert = jest
      .fn()
      .mockResolvedValueOnce({ id: 'lt_summary_after' })
      .mockResolvedValueOnce({ id: 'lt_desc_before' })
      .mockResolvedValueOnce({ id: 'lt_desc_after' });
    const createMany = jest.fn().mockResolvedValue({ count: 3 });
    const tx = {
      listingText: { upsert },
      changeEvent: { createMany },
    } as unknown as Prisma.TransactionClient;

    const changes: DetectedChange[] = [
      { field: 'title', before: 'Old title', after: 'New title' },
      { field: 'summary', before: null, after: '5' },
      { field: 'description', before: '8', after: '8' },
    ];
    const prev = makeSnapshot({
      summary: null,
      description: 'Old desc',
    });
    const next = makeSnapshot({
      summary: 'Short',
      description: 'New desc',
    });
    const texts = textFieldChanges(prev, next, changes);

    await writeChangeEvents(tx, 'app_1', changes, {
      texts,
      scope: { country: 'de', localization: 'de' },
    });

    expect(upsert).toHaveBeenCalledTimes(3);
    expect(upsert).toHaveBeenNthCalledWith(1, {
      where: {
        appId_field_hash: {
          appId: 'app_1',
          field: 'summary',
          hash: textHash('Short'),
        },
      },
      create: {
        appId: 'app_1',
        field: 'summary',
        text: 'Short',
        hash: textHash('Short'),
      },
      update: {},
      select: { id: true },
    });
    expect(upsert).toHaveBeenNthCalledWith(2, {
      where: {
        appId_field_hash: {
          appId: 'app_1',
          field: 'description',
          hash: textHash('Old desc'),
        },
      },
      create: {
        appId: 'app_1',
        field: 'description',
        text: 'Old desc',
        hash: textHash('Old desc'),
      },
      update: {},
      select: { id: true },
    });
    expect(upsert).toHaveBeenNthCalledWith(3, {
      where: {
        appId_field_hash: {
          appId: 'app_1',
          field: 'description',
          hash: textHash('New desc'),
        },
      },
      create: {
        appId: 'app_1',
        field: 'description',
        text: 'New desc',
        hash: textHash('New desc'),
      },
      update: {},
      select: { id: true },
    });
    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          appId: 'app_1',
          field: 'title',
          before: 'Old title',
          after: 'New title',
          country: 'de',
          localization: 'de',
        },
        {
          appId: 'app_1',
          field: 'summary',
          before: null,
          after: '5',
          afterTextId: 'lt_summary_after',
          country: 'de',
          localization: 'de',
        },
        {
          appId: 'app_1',
          field: 'description',
          before: '8',
          after: '8',
          beforeTextId: 'lt_desc_before',
          afterTextId: 'lt_desc_after',
          country: 'de',
          localization: 'de',
        },
      ],
    });
  });

  it('reuses an existing row returned by upsert without modifying it', async () => {
    const upsert = jest.fn().mockResolvedValue({ id: 'lt_existing' });
    const tx = {
      listingText: { upsert },
    } as unknown as Pick<Prisma.TransactionClient, 'listingText'>;

    const texts: ChangeTextsMap = new Map([
      ['description', { before: 'Same', after: 'Same' }],
    ]);

    const ids = await storeListingTexts(tx, 'app_1', texts);

    expect(upsert).toHaveBeenCalledTimes(1);
    expect(ids.get('description\0Same')).toBe('lt_existing');
  });

  it('does nothing when given an empty change list', async () => {
    const upsert = jest.fn();
    const createMany = jest.fn();
    const tx = {
      listingText: { upsert },
      changeEvent: { createMany },
    } as unknown as Prisma.TransactionClient;

    await writeChangeEvents(tx, 'app_1', [], { texts: new Map() });

    expect(upsert).not.toHaveBeenCalled();
    expect(createMany).not.toHaveBeenCalled();
  });
});

describe('toChangeTextComparison', () => {
  it('returns the before and after text of a text field change', () => {
    expect(
      toChangeTextComparison('ev_1', {
        id: 'ev_1',
        field: 'description',
        beforeText: { text: 'Before body' },
        afterText: { text: 'After body' },
      }),
    ).toEqual({
      eventId: 'ev_1',
      field: 'description',
      before: 'Before body',
      after: 'After body',
    });
  });

  it('returns null before text when only the after side is linked', () => {
    expect(
      toChangeTextComparison('ev_2', {
        id: 'ev_2',
        field: 'summary',
        beforeText: null,
        afterText: { text: 'First short' },
      }),
    ).toEqual({
      eventId: 'ev_2',
      field: 'summary',
      before: null,
      after: 'First short',
    });
  });

  it('keeps an empty string after text', () => {
    expect(
      toChangeTextComparison('ev_3', {
        id: 'ev_3',
        field: 'summary',
        beforeText: { text: 'Previous' },
        afterText: { text: '' },
      }),
    ).toEqual({
      eventId: 'ev_3',
      field: 'summary',
      before: 'Previous',
      after: '',
    });
  });

  it('throws NotFoundException when the event is missing', () => {
    expect(() => toChangeTextComparison('ev_missing', null)).toThrow(
      NotFoundException,
    );
  });

  it('throws NotFoundException for a non-text field', () => {
    expect(() =>
      toChangeTextComparison('ev_title', {
        id: 'ev_title',
        field: 'title',
        beforeText: null,
        afterText: { text: 'New title' },
      }),
    ).toThrow(NotFoundException);
  });

  it('throws NotFoundException when no after text is linked', () => {
    expect(() =>
      toChangeTextComparison('ev_unlinked', {
        id: 'ev_unlinked',
        field: 'description',
        beforeText: { text: 'Only before' },
        afterText: null,
      }),
    ).toThrow(NotFoundException);
  });
});
