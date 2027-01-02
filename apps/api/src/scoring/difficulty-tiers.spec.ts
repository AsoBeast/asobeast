import { computeDifficulty } from './difficulty';
import {
  difficultySignals,
  difficultyTiers,
  difficultyWithoutLeader,
  DifficultyPage,
} from './difficulty-tiers';
import { SerpApp } from './formulas';
import * as fixtures from './scoring-fixtures';

const apps = (
  length: number,
  of: (index: number) => Partial<SerpApp> = () => ({}),
): SerpApp[] =>
  Array.from({ length }, (_, index) => ({
    storeAppId: `app-${index + 1}`,
    title: `Trivia ${index + 1}`,
    ratingCount: 50_000,
    ...of(index),
  }));

const page = (
  top10: SerpApp[],
  overrides: Partial<DifficultyPage> = {},
): DifficultyPage => ({
  store: 'APP_STORE',
  keywordText: 'quiz',
  resultCount: 30,
  top10,
  competitors: [],
  ...overrides,
});

describe('difficultyTiers', () => {
  it('rates the top 10 as the stored score does', () => {
    const [, top10] = difficultyTiers(page(fixtures.F1_HEAD.top10));

    expect(top10.top).toBe(10);
    expect(top10.difficulty100).toBe(computeDifficulty(fixtures.F1_HEAD) * 10);
  });

  it('rates each tier on its own slice', () => {
    const strongTopFive = apps(10, (index) =>
      index < 5 ? { ratingCount: 1_000_000 } : { ratingCount: 1_000 },
    );

    const [top5, top10] = difficultyTiers(page(strongTopFive));

    expect(top5).toMatchObject({ top: 5, apps: 5, difficulty100: 53 });
    expect(top10).toMatchObject({ top: 10, apps: 10, difficulty100: 33 });
  });

  it('answers the top 20 from the deeper results only past ten of them', () => {
    const tops = (depth: number) =>
      difficultyTiers(page(apps(10), { competitors: apps(depth) })).map(
        ({ top, apps: held }) => [top, held],
      );

    expect(tops(10)).toEqual([
      [5, 5],
      [10, 10],
    ]);
    expect(tops(11)).toContainEqual([20, 11]);
    expect(tops(25)).toContainEqual([20, 20]);
  });

  it('says how many apps a short page holds', () => {
    expect(difficultyTiers(page(apps(6))).map((tier) => tier.apps)).toEqual([
      5, 6,
    ]);
    expect(difficultyTiers(page([]))).toEqual([]);
  });

  it('names the app with the fewest ratings, the higher placed on a tie', () => {
    const counts = [900, undefined, 240, Number.NaN, 240];
    const [top5] = difficultyTiers(
      page(apps(5, (index) => ({ ratingCount: counts[index] }))),
    );

    expect(top5.weakestApp).toEqual({
      storeAppId: 'app-3',
      title: 'Trivia 3',
      ratingCount: 240,
      position: 3,
    });
    expect(top5.medianRatingCount).toBe(240);
  });

  it('counts an app with zero ratings as known', () => {
    const [top5] = difficultyTiers(
      page(apps(5, (index) => ({ ratingCount: index === 4 ? 0 : 10 }))),
    );

    expect(top5.weakestApp).toMatchObject({ ratingCount: 0, position: 5 });
  });

  it('names no weakest app and no median when every count is unknown', () => {
    const [top5] = difficultyTiers(
      page(apps(5, () => ({ ratingCount: undefined }))),
    );

    expect(top5.weakestApp).toBeNull();
    expect(top5.medianRatingCount).toBeNull();
  });
});

describe('on Google Play', () => {
  const unratedUpTo = (last: number) =>
    page(
      apps(10, (index) => (index < last ? { ratingCount: undefined } : {})),
      { store: 'GOOGLE_PLAY' },
    );

  it.each([
    [4, [5, 10]],
    [5, [10]],
    [10, []],
  ])(
    'with the first %d rating counts unknown, answers the tiers %j',
    (last, tops) => {
      const tiers = difficultyTiers(unratedUpTo(last));
      expect(tiers.map(({ top }) => top)).toEqual(tops);
    },
  );
});

describe('difficultyWithoutLeader', () => {
  const brandPage = (rest: SerpApp[], store: DifficultyPage['store']) =>
    page([{ title: 'GeoGuessr', ratingCount: 1_000_000 }, ...rest], {
      store,
      keywordText: 'geoguessr',
    });

  it('rates the apps below the brand', () => {
    const rest = apps(9, () => ({ ratingCount: 800 }));
    expect(difficultyWithoutLeader(brandPage(rest, 'APP_STORE'))).toBe(13);
  });

  it.each(['APP_STORE', 'GOOGLE_PLAY'] as const)(
    'answers nothing when the brand is the only app on %s',
    (store) => {
      expect(difficultyWithoutLeader(brandPage([], store))).toBeNull();
    },
  );

  it('answers nothing on Google Play when no other rating count is known', () => {
    const rest = apps(9, () => ({ ratingCount: undefined }));
    expect(difficultyWithoutLeader(brandPage(rest, 'GOOGLE_PLAY'))).toBeNull();
  });
});

describe('difficultySignals', () => {
  const signalsOf = (of: (index: number) => Partial<SerpApp>, length = 10) =>
    difficultySignals({ top10: apps(length, of), keywordText: 'quiz' });

  const targeted = (index: number) => ({ title: `Quiz ${index}` });

  it.each([
    [2, true],
    [3, false],
  ])('with %d titles on the phrase, a title gap is %s', (titles, raised) => {
    const signals = signalsOf((index) =>
      index < titles ? targeted(index) : {},
    );
    expect(signals.includes('titleGap')).toBe(raised);
  });

  it.each([
    [2, 999, false],
    [3, 999, true],
    [3, 1_000, false],
  ])(
    'with %d apps at %d ratings, weak competitors is %s',
    (weak, ratingCount, raised) => {
      const signals = signalsOf((index) => ({
        ...targeted(index),
        ...(index < weak ? { ratingCount } : {}),
      }));
      expect(signals).toEqual(raised ? ['weakCompetitors'] : []);
    },
  );

  it('does not take an unknown rating count for a weak one', () => {
    expect(
      signalsOf((index) => ({ ...targeted(index), ratingCount: undefined })),
    ).toEqual([]);
  });

  it.each([
    [1, 365, false],
    [2, 365, true],
    [2, 366, false],
  ])(
    'with %d apps released %d days ago, an active market is %s',
    (fresh, daysSinceRelease, raised) => {
      const signals = signalsOf((index) => ({
        ...targeted(index),
        ...(index < fresh ? { daysSinceRelease } : {}),
      }));
      expect(signals).toEqual(raised ? ['activeMarket'] : []);
    },
  );

  it('counts an app out today as new and leaves out one not released yet', () => {
    const releasedDaysAgo = (daysSinceRelease: number) =>
      signalsOf(() => ({ title: 'Quiz Night', daysSinceRelease }));
    expect(releasedDaysAgo(0)).toContain('activeMarket');
    expect(releasedDaysAgo(-1)).not.toContain('activeMarket');
  });

  it('judges only a page of ten results', () => {
    const open = () => ({ ratingCount: 5, daysSinceRelease: 5 });
    expect(signalsOf(open)).toEqual([
      'titleGap',
      'weakCompetitors',
      'activeMarket',
    ]);
    expect(signalsOf(open, 9)).toEqual([]);
  });
});
