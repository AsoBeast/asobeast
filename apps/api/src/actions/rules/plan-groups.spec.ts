import type { MetadataFieldAudit } from '@asobeast/shared';
import { groupStart, planGroupOf } from './plan-groups';
import { contextApp, marketEntry } from './rule-context.fixture';

const field = (
  name: MetadataFieldAudit['field'],
  value: string,
  limit = 30,
): MetadataFieldAudit => ({
  field: name,
  value,
  chars: value.length,
  limit,
  indexed: true,
  issues: [],
});

const listing = (title: string, subtitle: string): MetadataFieldAudit[] => [
  field('title', title),
  field('subtitle', subtitle),
];

const HOME = listing('Budget', 'Plan your money');
const GERMAN = listing('Budget', 'Plane dein Geld');

const appStore = (markets: Array<[string, MetadataFieldAudit[]]>) =>
  contextApp({
    metadataFields: HOME,
    marketMetadata: markets.map(([country, fields]) =>
      marketEntry(country, { fields }),
    ),
  });

describe('planGroupOf', () => {
  const app = appStore([
    ['at', GERMAN],
    ['de', GERMAN],
    ['fr', listing('Budget', 'Planifiez votre argent')],
    ['gb', listing('Budget', 'Plan your pounds')],
    ['ie', listing('Budget', 'Plan your pounds')],
  ]);

  it('puts two storefronts that read one localization in one group', () => {
    expect(planGroupOf(app, 'de')).toBe(planGroupOf(app, 'at'));
    expect(planGroupOf(app, 'gb')).toBe(planGroupOf(app, 'ie'));
  });

  it('keeps storefronts of other localizations apart', () => {
    expect(planGroupOf(app, 'de')).not.toBe(planGroupOf(app, 'us'));
    expect(planGroupOf(app, 'de')).not.toBe(planGroupOf(app, 'fr'));
  });

  it('keeps every Google Play country its own group', () => {
    const play = contextApp({
      store: 'GOOGLE_PLAY',
      metadataFields: HOME,
      marketMetadata: [marketEntry('gb', { fields: HOME })],
    });

    expect(planGroupOf(play, 'gb')).toBe('gb');
    expect(planGroupOf(play, 'us')).toBe('us');
  });

  it('names the home group by a recorded home default', () => {
    const app = contextApp({
      defaultLocalization: 'pl',
      metadataFields: HOME,
      marketMetadata: [marketEntry('de', { fields: HOME })],
    });

    expect(planGroupOf(app, 'us')).toBe('pl');
    expect(planGroupOf(app, 'de')).toBe('pl');
  });

  it('groups a market that shows the home listing with home', () => {
    expect(planGroupOf(appStore([['de', HOME]]), 'de')).toBe(
      planGroupOf(appStore([['de', HOME]]), 'us'),
    );
  });

  it('keeps a market with its own text in its localization', () => {
    expect(planGroupOf(appStore([['de', GERMAN]]), 'de')).toBe('de');
  });

  it('keeps a translated market apart when only its title and subtitle match home', () => {
    const translated = [
      ...listing('Lumen', ''),
      field('description', 'Ein Fotoeditor für jeden Tag', 4000),
    ];
    const app = contextApp({
      metadataFields: [
        ...listing('Lumen', ''),
        field('description', 'A photo editor for every day', 4000),
      ],
      marketMetadata: [marketEntry('de', { fields: translated })],
    });

    expect(planGroupOf(app, 'de')).toBe('de');
  });

  it('keeps a recorded localization apart though its text equals home', () => {
    const app = contextApp({
      metadataFields: HOME,
      recordedLocalizations: new Set(['en-US', 'de']),
      marketMetadata: [marketEntry('de', { fields: HOME })],
    });

    expect(planGroupOf(app, 'de')).toBe('de');
  });

  it('never groups a market with home when the home title is unknown', () => {
    const app = contextApp({ marketMetadata: [marketEntry('de')] });

    expect(planGroupOf(app, 'de')).toBe('de');
  });
});

describe('groupStart', () => {
  it('opens a group with the smallest free count of its markets', () => {
    const start = groupStart([
      [field('keywordField', 'x'.repeat(90), 100)],
      [field('keywordField', 'x'.repeat(86), 100)],
    ]);

    expect(start.chars.get('keywordField')).toBe(10);
    expect(start.words.size).toBe(0);
  });

  it('keeps a field only one market holds', () => {
    const start = groupStart([
      [field('subtitle', 'abc')],
      [field('keywordField', 'x'.repeat(90), 100)],
    ]);

    expect(start.chars).toEqual(
      new Map([
        ['subtitle', 27],
        ['keywordField', 10],
      ]),
    );
  });
});
