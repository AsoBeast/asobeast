import { MetadataField, TrackedKeywordItem } from '@asobeast/shared';
import { fieldSwaps, SwapFacts } from './field-swap';
import { appNamesIn } from './swap-facts';
import { tracked } from './listing-audit.fixture';

const keyword = (
  text: string,
  latestPosition: number | null = 12,
  opportunity: number | null = 20,
): TrackedKeywordItem => ({ ...tracked(text), latestPosition, opportunity });

const incoming = keyword('new phrase', null, 50);

const facts = (
  others: TrackedKeywordItem[],
  title = '',
  unwanted: string[] = [],
): SwapFacts => ({
  names: appNamesIn(title, []),
  keywordsIn: () => others,
  unwantedIn: () => new Set(unwanted),
});

const fieldSwap = (
  field: MetadataField,
  value: string,
  next: TrackedKeywordItem,
  others: TrackedKeywordItem[],
) =>
  fieldSwaps(facts(others, field === 'title' ? value : ''))(field, value, next);

describe('fieldSwaps', () => {
  it('keeps the words of keywords that rank and frees the others', () => {
    expect(
      fieldSwap('subtitle', 'Credit, Cash back, Savings', incoming, [
        keyword('savings account'),
        keyword('credit card', 13),
        keyword('cash advance', null),
      ]),
    ).toEqual({ keeps: ['credit', 'savings'], freed: 10 });
  });

  it('never gives up the words of a keyword worth as much as the new one', () => {
    const words = (opportunity: number | null) =>
      fieldSwap('keywordField', 'maps,trails', incoming, [
        keyword('trails', null, opportunity),
      ]).keeps;

    expect(words(51)).toEqual(['trails']);
    expect(words(50)).toEqual(['trails']);
    expect(words(49)).toEqual([]);
    expect(words(null)).toEqual([]);
  });

  it('keeps the words the new keyword already has in the field', () => {
    const photoEditor = keyword('photo editor', null, 50);

    expect(
      fieldSwap('subtitle', 'Photo and Maps', photoEditor, [photoEditor]).keeps,
    ).toEqual(['photo']);
  });

  it('keeps another form of a ranking word', () => {
    expect(
      fieldSwap('subtitle', 'Habits and goals', incoming, [
        keyword('habit tracker'),
      ]),
    ).toEqual({ keeps: ['habits'], freed: 6 });
  });

  it('keeps a word that holds a ranking word in a script without spaces', () => {
    expect(
      fieldSwap('subtitle', '計算ゲーム 毎日', incoming, [keyword('計算')])
        .keeps,
    ).toEqual(['計算ゲーム']);
  });

  it('keeps the name of the app in a title', () => {
    expect(fieldSwap('title', 'StudyGe: World Map Quiz', incoming, [])).toEqual(
      { keeps: ['studyge'], freed: 15 },
    );
    expect(fieldSwap('title', 'Budget Planner Pro', incoming, [])).toEqual({
      keeps: ['budget', 'planner', 'pro'],
      freed: 0,
    });
  });

  it.each([
    ['Habit Tracker - Habitify', ['habit', 'tracker', 'habitify']],
    ['Sleep Sounds | Calm', ['sleep', 'sounds', 'calm']],
    ['Budget: Money & Bills: Penny', ['budget', 'penny']],
    ['Penny: Budget, Bills, Money Log', ['penny']],
  ])('keeps the name wherever "%s" writes it', (title, keeps) => {
    expect(fieldSwap('title', title, incoming, []).keeps).toEqual(keeps);
  });

  it.each([
    ['wi-fi analyzer', 'WiFi Analyzer Pro', ['wifi', 'analyzer']],
    ['wifi analyzer', 'Wi-Fi Analyzer Pro', ['wi', 'fi', 'analyzer']],
    ['todo list', 'My To-Do List', ['to', 'do', 'list']],
    ['to-do list', 'My To-Do List', ['to', 'do', 'list']],
    ['tracker for kids', 'Tracker for Kids', ['tracker', 'for', 'kids']],
    ['habit app', 'Habit App for You', ['habit', 'app']],
    ['sleep for kids', 'Kids Music for Sleep', ['kids', 'sleep']],
  ])('keeps the words "%s" ranks with in "%s"', (text, subtitle, keeps) => {
    expect(
      fieldSwap('subtitle', subtitle, incoming, [keyword(text, 4)]).keeps,
    ).toEqual(keeps);
  });

  it('keeps the name in every field that holds the whole of it', () => {
    const keeps = (field: MetadataField, value: string) =>
      fieldSwaps(facts([], 'Habit Tracker - Habitify'))(field, value, incoming)
        .keeps;

    expect(keeps('shortDescription', 'Habitify builds good habits')).toEqual([
      'habitify',
    ]);
    expect(keeps('subtitle', 'A habit a day')).toEqual([]);
  });

  it('keeps the words of an own brand keyword that does not rank', () => {
    const brand: TrackedKeywordItem = {
      ...keyword('penny wallet', null, 1),
      keywordClass: 'ownBrand',
    };

    expect(
      fieldSwap('subtitle', 'Penny Wallet and bills', incoming, [brand]).keeps,
    ).toEqual(['penny', 'wallet']);
  });

  it('gives up a word the listing check says to remove, whatever it is worth', () => {
    const swap = fieldSwaps(
      facts([keyword('budget', 2), keyword('saving', 5)], '', ['budget']),
    );

    expect(swap('keywordField', 'budget,money,saving', incoming)).toEqual({
      keeps: ['saving'],
      freed: 13,
    });
  });

  it('counts every place a word it frees is written', () => {
    expect(
      fieldSwap(
        'shortDescription',
        'Notes, notes and more notes',
        incoming,
        [],
      ),
    ).toEqual({ keeps: [], freed: 23 });
    expect(
      fieldSwap('shortDescription', 'Notes, notes and maps', incoming, [
        keyword('notes'),
      ]),
    ).toEqual({ keeps: ['notes'], freed: 5 });
  });

  it('counts the words of a keyword field', () => {
    expect(
      fieldSwap('keywordField', 'maps,hiking,trails', incoming, [
        keyword('trails'),
      ]),
    ).toEqual({ keeps: ['trails'], freed: 12 });
  });

  it('weighs one field for each keyword and each field on its own', () => {
    const swap = fieldSwaps(
      facts([keyword('trails', null, 30), keyword('maps')], 'Compass: Maps'),
    );
    const keeps = (
      field: MetadataField,
      value: string,
      opportunity: number | null,
    ) => swap(field, value, keyword('new phrase', null, opportunity)).keeps;

    expect(keeps('keywordField', 'maps,trails', 50)).toEqual(['maps']);
    expect(keeps('keywordField', 'maps,trails', 30)).toEqual([
      'maps',
      'trails',
    ]);
    expect(keeps('subtitle', 'Trails', 20)).toEqual(['trails']);
    expect(keeps('title', 'Compass: Maps', 50)).toEqual(['compass', 'maps']);
  });
});
