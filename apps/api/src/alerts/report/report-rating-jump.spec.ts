import { Translator } from '../../i18n/translator';
import { ratingSpike, rival } from '../listing-events.fixture';
import { factsOf } from './report-facts';
import { ratingJumpRow, ratingJumpSentence } from './report-rating-jump';

const translate = new Translator().bind('en', 'alerts');

describe('ratingJumpSentence', () => {
  it('compares the gain with the usual day', () => {
    expect(ratingJumpSentence(ratingSpike(), translate)).toBe(
      'Rival, a competitor, gained 1,240 ratings on 3 Nov 2026, about 41 times its usual 30',
    );
  });

  it('keeps the half of a median between two days', () => {
    expect(
      ratingJumpSentence(ratingSpike({ added: 25, usual: 2.5 }), translate),
    ).toBe(
      'Rival, a competitor, gained 25 ratings on 3 Nov 2026, about 10 times its usual 2.5',
    );
  });

  it('never divides by a usual day of none', () => {
    const fromNone = ratingSpike({ added: 20, usual: 0 });

    expect(ratingJumpSentence(fromNone, translate)).toBe(
      'Rival, a competitor, gained 20 ratings on 3 Nov 2026, where it usually gains none',
    );
    expect(ratingJumpRow(fromNone)).toEqual({
      kind: 'text',
      text: '3 Nov 2026 · 20 ratings gained, usually none',
      detail: null,
    });
  });

  it('words an app the store gave no name', () => {
    const unnamed = ratingSpike({ app: { ...rival, name: null } });

    expect(ratingJumpSentence(unnamed, translate)).toMatch(
      /^An app, a competitor, gained/,
    );
    expect(
      ratingJumpSentence(unnamed, new Translator().bind('en-XA', 'alerts')),
    ).toMatch(/^\[\[Añ áþþ on\], /);
  });
});

describe('rating jump facts', () => {
  it('lists the facts of a single alert', () => {
    expect(factsOf(ratingSpike())).toEqual([
      { label: 'Type', value: 'Competitor' },
      { label: 'Day', value: '3 Nov 2026' },
      { label: 'Ratings gained', value: '1,240' },
      { label: 'Usual gain', value: '30 a day' },
    ]);
  });
});
