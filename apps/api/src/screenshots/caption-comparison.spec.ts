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

  it('names every change when nothing is unread, also of a caption that stood twice', () => {
    expect(
      compareCaptions(
        listed(read('Track habits'), read('b', 'Track habits')),
        listed(read('Track habits'), read('c', 'Plan your day')),
      ),
    ).toEqual({
      before: ['Track habits', 'Track habits'],
      after: ['Track habits', 'Plan your day'],
      added: ['Plan your day'],
      removed: ['Track habits'],
    });
  });

  it('compares the others when unchanged images stand around an unread one', () => {
    expect(
      compareCaptions(
        listed(
          read('Plan your week'),
          read('Keep this'),
          read('Share meals'),
          read('Cook more'),
          read('Eat well'),
        ),
        listed(
          read('Track sleep'),
          read('Keep this'),
          unread('new'),
          read('Cook more'),
          read('Wake rested'),
        ),
      ),
    ).toEqual({
      before: ['Plan your week', 'Keep this', 'Cook more', 'Eat well'],
      after: ['Track sleep', 'Keep this', 'Cook more', 'Wake rested'],
      added: ['Track sleep', 'Wake rested'],
      removed: ['Plan your week', 'Eat well'],
    });
  });

  it('does not report a caption as gone that an unread screenshot can still show', () => {
    expect(
      compareCaptions(
        listed(
          read('A plan'),
          read('Better sleep'),
          read('Count steps'),
          read('Drink water'),
          read('Eat well'),
        ),
        listed(
          read('New look'),
          read('a2', 'A plan'),
          read('b2', 'Better sleep'),
          unread('c2'),
          unread('d2'),
        ),
      ),
    ).toEqual({
      before: ['A plan', 'Better sleep'],
      after: ['New look', 'A plan', 'Better sleep'],
      added: ['New look'],
      removed: [],
    });
  });

  it('does not report a caption as new that an unread screenshot could show before', () => {
    expect(
      compareCaptions(
        listed(read('A plan'), read('Better sleep'), unread('c')),
        listed(
          read('b2', 'Better sleep'),
          read('c2', 'Count steps'),
          read('d2', 'Drink water'),
        ),
      ),
    ).toEqual({
      before: ['A plan', 'Better sleep'],
      after: ['Better sleep'],
      added: [],
      removed: ['A plan'],
    });
  });

  it('doubts a caption beside an unread image when nothing stands between them', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), read('Share meals'), read('Keep this')),
        listed(read('Track sleep'), unread('new'), read('Keep this')),
      ),
    ).toEqual({
      before: ['Keep this'],
      after: ['Track sleep', 'Keep this'],
      added: ['Track sleep'],
      removed: [],
    });
  });

  it.each([
    [
      'an unread image moved',
      listed(read('Plan your week'), read('Keep this'), read('c')),
      listed(unread('c'), read('Keep this'), unread('a2')),
    ],
    [
      'an image took the place of another with the same caption',
      listed(
        read('Plan your week'),
        read('b', 'Share meals'),
        read('Keep this'),
        read('c', 'Share meals'),
      ),
      listed(
        read('Track sleep'),
        read('c', 'Share meals'),
        read('Keep this'),
        unread('a2'),
      ),
    ],
    [
      'one copy of an image listed twice gave way to the unread one',
      listed(read('Twin'), read('Keep this'), read('Twin'), read('Eat well')),
      listed(
        read('Twin'),
        read('Keep this'),
        unread('d2'),
        read('Wake rested'),
      ),
    ],
  ])('does not report a caption as gone when %s', (_when, before, after) => {
    expect(compareCaptions(before, after)).toMatchObject({ removed: [] });
  });

  it('keeps the copy it can still see of a caption that stood twice', () => {
    expect(
      compareCaptions(
        listed(read('a', 'Track habits'), read('b', 'Track habits')),
        listed(read('a', 'Track habits'), unread('b2'), read('Plan your day')),
      ),
    ).toEqual({
      before: ['Track habits'],
      after: ['Track habits', 'Plan your day'],
      added: ['Plan your day'],
      removed: [],
    });
  });

  it('answers nothing when no caption of one snapshot is certain', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), read('Share meals')),
        listed(read('Track sleep'), unread('new')),
      ),
    ).toBeNull();
  });

  it('trusts no unchanged image once another caption moved', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), read('Keep this'), read('Share meals')),
        listed(read('c2', 'Share meals'), read('Keep this'), unread('a2')),
      ),
    ).toMatchObject({ added: [], removed: [] });
  });

  it('leaves the caption out that took the place of an unread screenshot', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), read('Keep this'), unread('old')),
        listed(read('Track sleep'), read('Keep this'), read('Share meals')),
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

  it('reports nothing when a new unread image comes with another number of screenshots', () => {
    expect(
      compareCaptions(
        listed(read('Plan your week'), read('Share meals'), read('Keep this')),
        listed(read('Plan your week'), unread('new')),
      ),
    ).toMatchObject({ added: [], removed: [] });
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
    'reports nothing when an unread image changed places with %s',
    (_which, before, after) => {
      expect(compareCaptions(before, after)).toMatchObject({
        added: [],
        removed: [],
      });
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
