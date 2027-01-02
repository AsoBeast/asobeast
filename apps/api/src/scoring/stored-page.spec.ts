import { readStoredPage } from './stored-page';

describe('readStoredPage', () => {
  it('reads the apps of both stored lists', () => {
    const app = {
      storeAppId: '1',
      title: 'Quiz',
      developer: 'Acme',
      ratingCount: 12,
      daysSinceRelease: 40,
    };

    expect(
      readStoredPage({ resultCount: 30, top10: [app], competitors: [app] }),
    ).toEqual({ resultCount: 30, top10: [app], competitors: [app] });
  });

  it.each([null, undefined, [], 'text', {}, { top10: 'text' }])(
    'finds no stored results in %j',
    (stats) => {
      expect(readStoredPage(stats)).toBeNull();
    },
  );

  it('reads a page stored without the deeper results', () => {
    expect(readStoredPage({ top10: [{ title: 'Quiz' }] })).toMatchObject({
      resultCount: 1,
      competitors: [],
    });
  });

  it('keeps the place of an app it cannot read', () => {
    const page = readStoredPage({
      top10: [null, { title: 'Quiz', ratingCount: '12' }],
    });

    expect(page?.top10).toHaveLength(2);
    expect(page?.top10[0].title).toBe('');
    expect(page?.top10[1].ratingCount).toBeUndefined();
  });
});
