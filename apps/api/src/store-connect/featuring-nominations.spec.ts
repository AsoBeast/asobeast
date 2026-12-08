import type { AscNomination } from './asc-listing-api';
import { countNominations } from './featuring-nominations';

const NOW = new Date('2026-11-19T00:00:00.000Z');

const nominationOf = (
  overrides: Partial<AscNomination> & Pick<AscNomination, 'state'>,
): AscNomination => ({
  id: `nomination-${overrides.state}-${overrides.publishStartDate ?? ''}`,
  submittedDate: null,
  publishStartDate: null,
  publishEndDate: null,
  ...overrides,
});

describe('countNominations', () => {
  it('counts drafts and submitted nominations', () => {
    const counts = countNominations(
      [
        nominationOf({ state: 'DRAFT' }),
        nominationOf({ state: 'DRAFT' }),
        nominationOf({
          state: 'SUBMITTED',
          submittedDate: '2026-11-01T00:00:00.000Z',
        }),
      ],
      NOW,
    );

    expect(counts).toMatchObject({ draft: 2, submitted: 1 });
  });

  it('keeps the running window of the newest publish start', () => {
    const counts = countNominations(
      [
        nominationOf({
          state: 'SUBMITTED',
          submittedDate: '2026-09-01T00:00:00.000Z',
          publishStartDate: '2026-10-01T00:00:00.000Z',
          publishEndDate: '2026-10-31T00:00:00.000Z',
        }),
        nominationOf({
          state: 'SUBMITTED',
          submittedDate: '2026-10-20T00:00:00.000Z',
          publishStartDate: '2026-11-10T00:00:00.000Z',
          publishEndDate: '2026-12-10T00:00:00.000Z',
        }),
      ],
      NOW,
    );

    expect(counts.publishStartDate).toEqual(
      new Date('2026-11-10T00:00:00.000Z'),
    );
    expect(counts.publishEndDate).toEqual(new Date('2026-12-10T00:00:00.000Z'));
  });

  it('answers no window without a submitted nomination', () => {
    const counts = countNominations([nominationOf({ state: 'DRAFT' })], NOW);

    expect(counts).toMatchObject({
      submittedDate: null,
      publishStartDate: null,
      publishEndDate: null,
    });
  });
});
