import { describe, expect, it } from 'vitest';
import { listingSegments } from './listing-segments';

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
