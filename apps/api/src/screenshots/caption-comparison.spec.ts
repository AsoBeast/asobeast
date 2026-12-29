import { compareCaptions, type SettledScreenshot } from './caption-comparison';

const read = (image: string, caption: string | null = image) => ({
  assetKey: image,
  status: caption === null ? 'blank' : 'read',
  caption,
  recipe: 'ocr2:eng',
});

const unread = (image: string) => ({
  assetKey: image,
  status: 'failed',
  caption: null,
  recipe: null,
});

const listed = (
  ...rows: Omit<SettledScreenshot, 'position'>[]
): SettledScreenshot[] =>
  rows.map((row, index) => ({ ...row, position: index + 1 }));

describe('compareCaptions', () => {
  it('names the captions that appeared and disappeared', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), read('Keep this')),
        listed(read('Track sleep'), read('Keep this')),
      ),
    ).toEqual({
      before: ['Plan your week', 'Keep this'],
      after: ['Track sleep', 'Keep this'],
      added: ['Track sleep'],
      removed: ['Plan your week'],
    });
  });

  it('leaves the caption out whose place an unread screenshot took', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), read('Share meals'), read('Keep this')),
        listed(read('Track sleep'), unread('new'), read('Keep this')),
      ),
    ).toEqual({
      before: ['Plan your week', 'Keep this'],
      after: ['Track sleep', 'Keep this'],
      added: ['Track sleep'],
      removed: ['Plan your week'],
    });
  });

  it('leaves the caption out that took the place of an unread screenshot', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), unread('old')),
        listed(read('Track sleep'), read('Share meals')),
      ),
    ).toMatchObject({ added: ['Track sleep'], removed: ['Plan your week'] });
  });

  it('ignores an image unread in both snapshots wherever it stands', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), unread('broken'), read('Keep this')),
        listed(
          unread('broken'),
          read('Track sleep'),
          read('Keep this'),
          read('Share meals'),
        ),
      ),
    ).toMatchObject({
      added: ['Track sleep', 'Share meals'],
      removed: ['Plan your week'],
    });
  });

  it.each([
    ['before', unread('late'), read('late', 'Share meals')],
    ['now', read('late', 'Share meals'), unread('late')],
  ])(
    'never reports the caption of an image that was unread only %s',
    (_when, then, now) => {
      expect(
        compareCaptions(
          listed(read('Keep this'), then),
          listed(read('Keep this'), now),
        ),
      ).toMatchObject({ added: [], removed: [] });
    },
  );

  it('answers nothing when a new unread image comes with another number of screenshots', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), read('Share meals'), read('Keep this')),
        listed(read('Plan your week'), unread('new')),
      ),
    ).toBeNull();
  });

  it.each([
    [
      'the screenshot before it',
      listed(read('Plan your week'), read('Share meals')),
      listed(read('b2', 'Share meals'), unread('a2')),
    ],
    [
      'the screenshot after it',
      listed(unread('a'), read('Share meals')),
      listed(read('b2', 'Share meals'), read('a2', 'Plan your week')),
    ],
  ])(
    'answers nothing when an unread image changed places with %s',
    (_which, before, after) => {
      expect(compareCaptions(before, after)).toBeNull();
    },
  );

  it.each([
    ['every screenshot is unread', listed(unread('a')), listed(read('b'))],
    ['a snapshot has no screenshots', [], listed(read('b'))],
    [
      'a screenshot still waits',
      listed(read('a')),
      listed({ ...unread('b'), status: 'pending' }),
    ],
    [
      'a screenshot was skipped',
      listed({ ...unread('a'), status: 'skipped' }),
      listed(read('b')),
    ],
    [
      'the recipes differ',
      listed({ ...read('a'), recipe: 'ocr1:eng' }),
      listed(read('b')),
    ],
    [
      'one snapshot mixes recipes',
      listed(read('a'), { ...read('c'), recipe: 'ocr1:eng' }),
      listed(read('b'), read('c')),
    ],
  ])('answers nothing when %s', (_when, before, after) => {
    expect(compareCaptions(before, after)).toBeNull();
  });
});
