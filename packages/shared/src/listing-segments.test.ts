import { describe, expect, it } from 'vitest';
import { listingSegments, reviewSegments } from './listing-segments';

describe('listingSegments', () => {
  it('splits on sentence and list punctuation', () => {
    expect(
      listingSegments('Dark mode. Sync: fast, simple | free & open'),
    ).toEqual(['Dark mode', ' Sync', ' fast', ' simple ', ' free ', ' open']);
  });

  it('drops negated auxiliaries and contraction suffixes', () => {
    expect(
      listingSegments("It doesn't sync and the app's timer won't stop"),
    ).toEqual(['It   sync and the app timer   stop']);
  });

  it('separates words around a version number', () => {
    expect(listingSegments('Since 0.78.8 sync fails')).toEqual([
      'Since ',
      ' sync fails',
    ]);
  });

  it.each([
    ['Sell a flat! Find a home', ['Sell a flat', ' Find a home']],
    ['Lost? Find it fast', ['Lost', ' Find it fast']],
    ['Plan; track goals', ['Plan', ' track goals']],
    ['Juega ya ¡Gana premios', ['Juega ya ', 'Gana premios']],
    ['パズル！ゲーム？無料；', ['パズル', 'ゲーム', '無料', '']],
    ['Yle - journalismia', ['Yle', 'journalismia']],
    ['Notes \u2013 tasks \u2014 lists', ['Notes', 'tasks', 'lists']],
    ['Bank · Pay', ['Bank ', ' Pay']],
    ['cafe\u0301 · bar', ['cafe\u0301 ', ' bar']],
    ['주식 · 증권', ['주식 ', ' 증권']],
    ['¿Lost? Find it', ['', 'Lost', ' Find it']],
    ['توصيل؛ طعام', ['توصيل', ' طعام']],
    ['地図，天気', ['地図', '天気']],
    ['Wait for it\u2026 Pro', ['Wait for it', ' Pro']],
    ['Great app\r\nCrashes', ['Great app', '', 'Crashes']],
    ['Notes • Tasks', ['Notes ', ' Tasks']],
    ['Great app\nCrashes often', ['Great app', 'Crashes often']],
    ['توصيل، طعام', ['توصيل', ' طعام']],
    ['هل تبحث؟ اطلب', ['هل تبحث', ' اطلب']],
    ['Τράπεζα\u0387 πληρωμές', ['Τράπεζα', ' πληρωμές']],
    ['Ερώτηση\u037E απάντηση', ['Ερώτηση', ' απάντηση']],
    ['मौसम। समाचार', ['मौसम', ' समाचार']],
    ['天気。ニュース、地図', ['天気', 'ニュース', '地図']],
    ['Dcard：真實經驗分享｜旅遊', ['Dcard', '真實經驗分享', '旅遊']],
  ])('ends a segment at the sentence punctuation of %j', (text, expected) => {
    expect(listingSegments(text)).toEqual(expected);
  });

  it.each(['e-mail', 'Wi-Fi', 'Spider-Man', 'Notes -Pro', '2020\u20132021'])(
    'keeps the dash inside %j',
    (text) => {
      expect(listingSegments(text)).toEqual([text]);
    },
  );

  it.each([
    'Col·lecció de COL·LECCIONS',
    '哈利·波特',
    '주식·증권',
    'ハリー・ポッター',
    'cafe\u0301·bar',
    'caf\u00E9·bar',
  ])('keeps the middle dot between two letters of %j', (text) => {
    expect(listingSegments(text)).toEqual([text]);
  });

  it('drops a web address and ends the segment where it stood', () => {
    const segments = listingSegments('Kapılar www.turkiye.gov.tr Türkiye');

    expect(segments.filter((segment) => /www|gov/u.test(segment))).toEqual([]);
    expect(
      segments.filter(
        (segment) => segment.includes('Kapılar') && segment.includes('Türkiye'),
      ),
    ).toEqual([]);
  });

  it('drops an address that starts with its scheme', () => {
    expect(
      listingSegments('see https://example.org/a?b=1 now').filter((segment) =>
        /example|org/u.test(segment),
      ),
    ).toEqual([]);
  });

  it('keeps a word that only ends in www', () => {
    expect(listingSegments('Awww.cute pets')).toEqual(['Awww', 'cute pets']);
  });

  it('drops an address glued to a spaceless script and keeps the text around it', () => {
    const segments = listingSegments('詳しくはwww.example.com公式サイト');

    expect(segments.filter((segment) => segment.includes('example'))).toEqual(
      [],
    );
    expect(segments).toEqual(['詳しくは', '公式サイト']);
    expect(listingSegments('ดูที่https://x.co/a แอป')).toEqual(['ดูที่', ' แอป']);
  });

  it('ends an address at a closing bracket or quote and keeps the text after it', () => {
    expect(
      listingSegments('Help (https://example.org/a?b=1);offline tracking').join(
        '|',
      ),
    ).not.toMatch(/example|org/u);
    expect(
      listingSegments('Help (https://example.org);offline tracking').some(
        (segment) => segment.includes('offline tracking'),
      ),
    ).toBe(true);
    expect(
      listingSegments('"www.example.com" home').some((segment) =>
        segment.includes('home'),
      ),
    ).toBe(true);
  });

  it('ends an address at list punctuation and keeps the words after it', () => {
    const segments = listingSegments(
      'https://example.org,offline,private tracking',
    );

    expect(segments.join('|')).not.toMatch(/example|org/u);
    expect(segments.map((segment) => segment.trim())).toEqual(
      expect.arrayContaining(['offline', 'private tracking']),
    );
  });

  it('keeps a brand written as a domain', () => {
    expect(listingSegments('NU.nl')).toEqual(['NU', 'nl']);
    expect(listingSegments('Booking.com')).toEqual(['Booking', 'com']);
  });

  it('keeps a plain sentence whole', () => {
    expect(listingSegments('Habit tracker for focus')).toEqual([
      'Habit tracker for focus',
    ]);
  });
});

describe('reviewSegments', () => {
  it.each(["It doesn't sync", 'It doesn’t sync', 'It doesnt sync'])(
    'keeps the negation of %s as one word',
    (text) => {
      expect(reviewSegments(text)).toEqual(['It doesnt sync']);
    },
  );
});
