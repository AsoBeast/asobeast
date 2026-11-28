import { firstPagesToStore, PageRead } from './first-pages';

const ENGLISH = {
  title: 'Ukrzaliznytsia',
  subtitle: 'Train tickets online',
  description: 'Buy train tickets online',
  raw: { screenshots: ['en'] },
};

const UKRAINIAN = {
  title: 'Укрзалізниця',
  subtitle: 'Квитки на потяги',
  description: 'Купуйте квитки на потяги онлайн',
  raw: { screenshots: ['uk'], genres: ['Подорожі'] },
};

const RUSSIAN_REPEAT = {
  ...UKRAINIAN,
  subtitle: 'Путешествия',
  raw: { ...UKRAINIAN.raw, genres: ['Путешествия'] },
};

const RUSSIAN = {
  title: 'Укрзализныця',
  subtitle: 'Билеты на поезда',
  description: 'Покупайте билеты на поезда онлайн',
  raw: { screenshots: ['ru'] },
};

const first = (
  localization: PageRead['localization'],
  listing: PageRead['listing'],
): PageRead => ({ localization, listing, stored: false });

const stored = (
  localization: PageRead['localization'],
  listing: PageRead['listing'],
): PageRead => ({ localization, listing, stored: true });

const stores = (
  reads: PageRead[],
  declared: string[],
  anyFailed = false,
): string[] =>
  [...firstPagesToStore(reads, ENGLISH, declared, anyFailed).store].sort();

describe('firstPagesToStore', () => {
  it('stores two pages that differ from the default and from each other', () => {
    expect(
      stores([first('ru', RUSSIAN), first('uk', UKRAINIAN)], ['UK', 'EN']),
    ).toEqual(['ru', 'uk']);
  });

  it('stores no page that repeats the default', () => {
    expect(stores([first('uk', ENGLISH)], ['UK'])).toEqual([]);
  });

  it('keeps the declared page of two that repeat each other', () => {
    expect(
      stores(
        [first('ru', RUSSIAN_REPEAT), first('uk', UKRAINIAN)],
        ['UK', 'EN'],
      ),
    ).toEqual(['uk']);
  });

  it.each([
    ['both are declared', ['UK', 'RU']],
    ['neither is declared', ['EN']],
  ])('keeps the first page in read order when %s', (_case, declared) => {
    expect(
      stores([first('ru', RUSSIAN_REPEAT), first('uk', UKRAINIAN)], declared),
    ).toEqual(['ru']);
    expect(
      stores([first('uk', UKRAINIAN), first('ru', RUSSIAN_REPEAT)], declared),
    ).toEqual(['uk']);
  });

  it('answers nothing for a page stored before, which is always captured', () => {
    expect(
      stores([stored('ru', RUSSIAN_REPEAT), first('uk', UKRAINIAN)], ['UK']),
    ).toEqual(['uk']);
  });

  it('drops a first page that repeats a stored page of the same standing', () => {
    expect(
      stores([first('ru', RUSSIAN_REPEAT), stored('uk', UKRAINIAN)], ['EN']),
    ).toEqual([]);
  });

  it('lets a page that repeats the default drop no other page', () => {
    expect(
      stores([first('ru', ENGLISH), first('uk', UKRAINIAN)], ['RU']),
    ).toEqual(['uk']);
  });

  describe('while another read of the capture failed', () => {
    it('withholds a first page in an undeclared language', () => {
      const pages = firstPagesToStore(
        [first('ru', RUSSIAN_REPEAT)],
        ENGLISH,
        ['UK', 'EN'],
        true,
      );

      expect([...pages.store]).toEqual([]);
      expect(pages.withheld).toEqual(['ru']);
    });

    it('stores a first page in a declared language', () => {
      const pages = firstPagesToStore(
        [first('uk', UKRAINIAN)],
        ENGLISH,
        ['UK', 'EN'],
        true,
      );

      expect([...pages.store]).toEqual(['uk']);
      expect(pages.withheld).toEqual([]);
    });

    it.each([
      ['repeats the default', [first('ru', ENGLISH)]],
      [
        'repeats a declared page',
        [first('ru', RUSSIAN_REPEAT), first('uk', UKRAINIAN)],
      ],
    ])('withholds no page that %s', (_case, reads) => {
      expect(firstPagesToStore(reads, ENGLISH, ['UK'], true).withheld).toEqual(
        [],
      );
    });
  });
});
