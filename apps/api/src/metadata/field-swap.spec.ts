import { MetadataField, TrackedKeywordItem } from '@asobeast/shared';
import { fieldSwaps } from './field-swap';
import { tracked } from './listing-audit.fixture';

const keyword = (
  text: string,
  latestPosition: number | null = 12,
  opportunity: number | null = 20,
): TrackedKeywordItem => ({ ...tracked(text), latestPosition, opportunity });

const incoming = keyword('new phrase', null, 50);

const fieldSwap = (
  field: MetadataField,
  value: string,
  next: TrackedKeywordItem,
  others: TrackedKeywordItem[],
) => fieldSwaps(others)(field, value, next);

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

  it('counts the words of a keyword field', () => {
    expect(
      fieldSwap('keywordField', 'maps,hiking,trails', incoming, [
        keyword('trails'),
      ]),
    ).toEqual({ keeps: ['trails'], freed: 12 });
  });

  it('weighs one field for each keyword and each field on its own', () => {
    const swap = fieldSwaps([keyword('trails', null, 30), keyword('maps')]);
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
    expect(keeps('title', 'Trails: Maps', 50)).toEqual(['trails', 'maps']);
  });
});
