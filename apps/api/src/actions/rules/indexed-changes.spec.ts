import type { ActionChangeEvent } from '../action-context';
import {
  indexedChangesOf,
  KEYWORD_FIELD_RELEASE_DAYS,
} from './indexed-changes';
import { contextApp } from './rule-context.fixture';

const RELEASED = new Date('2026-07-20T09:00:00.000Z');

const savedDaysBefore = (days: number, localization = 'en-US') => ({
  localization,
  savedAt: new Date(RELEASED.getTime() - days * 86_400_000),
});

const event = (
  field: ActionChangeEvent['field'],
  country = 'us',
): ActionChangeEvent => ({ field, country, capturedAt: RELEASED });

const releaseOf = (
  overrides: Parameters<typeof contextApp>[0] = {},
  country = 'us',
) =>
  contextApp({
    changeEvents: [event('version', country)],
    keywordFieldSaves: [savedDaysBefore(5)],
    ...overrides,
  });

describe('indexedChangesOf', () => {
  it('counts a release that carried a keyword field saved before it', () => {
    expect(indexedChangesOf(releaseOf(), 'us')).toEqual([event('version')]);
  });

  it('leaves out a release whose keyword field was saved too long before', () => {
    expect(
      indexedChangesOf(
        releaseOf({
          keywordFieldSaves: [savedDaysBefore(KEYWORD_FIELD_RELEASE_DAYS + 1)],
        }),
        'us',
      ),
    ).toEqual([]);
  });

  it('counts a save on the last day of the span', () => {
    expect(
      indexedChangesOf(
        releaseOf({
          keywordFieldSaves: [savedDaysBefore(KEYWORD_FIELD_RELEASE_DAYS)],
        }),
        'us',
      ),
    ).toHaveLength(1);
  });

  it('reads only a keyword field of a localization the market reads', () => {
    const app = contextApp({
      changeEvents: [event('version'), event('version', 'de')],
      keywordFieldSaves: [savedDaysBefore(5, 'de')],
    });

    expect(indexedChangesOf(app, 'us')).toEqual([]);
    expect(indexedChangesOf(app, 'de')).toEqual([event('version', 'de')]);
  });

  it('reads the recorded default localization of the home market', () => {
    expect(
      indexedChangesOf(
        releaseOf({
          defaultLocalization: 'es-MX',
          keywordFieldSaves: [savedDaysBefore(5, 'es-MX')],
        }),
        'us',
      ),
    ).toHaveLength(1);
  });

  it('never counts a release on Google Play', () => {
    expect(indexedChangesOf(releaseOf({ store: 'GOOGLE_PLAY' }), 'us')).toEqual(
      [],
    );
  });

  it('leaves out a save made after the release', () => {
    expect(
      indexedChangesOf(
        releaseOf({ keywordFieldSaves: [savedDaysBefore(-1)] }),
        'us',
      ),
    ).toEqual([]);
  });

  it('leaves out a release with no keyword field save', () => {
    expect(
      indexedChangesOf(releaseOf({ keywordFieldSaves: [] }), 'us'),
    ).toEqual([]);
  });

  it('keeps the indexed listing fields of the market', () => {
    const app = contextApp({
      changeEvents: [
        event('title'),
        event('summary'),
        event('icon'),
        event('title', 'de'),
      ],
    });

    expect(indexedChangesOf(app, 'us')).toEqual([
      event('title'),
      event('summary'),
    ]);
  });
});
