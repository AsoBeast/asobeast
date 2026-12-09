import { Store } from '@prisma/client';
import { toDateKey } from '../analytics/days';
import { SearchSourceEpochRow } from './search-source-epochs';
import {
  baselineDays,
  closedDays,
  daySource,
  searchChangeDays,
} from './store-index-calendar';

const NOW = new Date('2026-12-10T00:30:00.000Z');

const at = (iso: string): Date => new Date(iso);

const dayOf = (key: string): Date => at(`${key}T00:00:00.000Z`);

const keys = (days: readonly Date[]): string[] => days.map(toDateKey);

const keysFrom = (first: string, last: string): string[] => {
  const out: string[] = [];
  for (let day = dayOf(first); day <= dayOf(last);) {
    out.push(toDateKey(day));
    day = new Date(day.getTime() + 86_400_000);
  }
  return out;
};

const epoch = (
  source: string,
  firstSeenAt: string,
  store: Store = 'GOOGLE_PLAY',
): SearchSourceEpochRow => ({ store, source, firstSeenAt: at(firstSeenAt) });

const OLD = epoch('google_play:1:direct', '2026-11-01T00:00:00.000Z');

describe('closedDays', () => {
  const first = at('2026-10-01T00:00:00.000Z');

  it('lists the last seven closed days, oldest first', () => {
    expect(keys(closedDays(NOW, first))).toEqual(
      keysFrom('2026-12-03', '2026-12-09'),
    );
  });

  it('never lists today', () => {
    expect(keys(closedDays(at('2026-12-10T23:59:59.000Z'), first))).toEqual(
      keysFrom('2026-12-03', '2026-12-09'),
    );
  });

  it('starts at the first epoch', () => {
    expect(keys(closedDays(NOW, at('2026-12-07T10:00:00.000Z')))).toEqual(
      keysFrom('2026-12-07', '2026-12-09'),
    );
    expect(closedDays(NOW, null)).toEqual([]);
  });
});

describe('daySource', () => {
  const epochs = [
    OLD,
    epoch('google_play:2:direct', '2026-12-07T10:00:00.000Z'),
  ];

  it('judges a day inside one epoch', () => {
    expect(daySource(dayOf('2026-11-20'), [OLD])).toEqual({
      source: 'google_play:1:direct',
      since: OLD.firstSeenAt,
      changed: false,
    });
  });

  it('marks the two days around a source change', () => {
    const changed = (key: string) => daySource(dayOf(key), epochs);
    expect(changed('2026-12-06')).toMatchObject({
      source: 'google_play:1:direct',
      changed: false,
    });
    expect(changed('2026-12-07')).toMatchObject({
      source: 'google_play:2:direct',
      changed: true,
    });
    expect(changed('2026-12-08')).toMatchObject({
      source: 'google_play:2:direct',
      changed: true,
    });
    expect(changed('2026-12-09')).toMatchObject({
      source: 'google_play:2:direct',
      changed: false,
    });
  });

  it('counts a start at midnight as clean for the next day', () => {
    const midnight = [
      OLD,
      epoch('google_play:2:direct', '2026-12-08T00:00:00.000Z'),
    ];
    expect(daySource(dayOf('2026-12-08'), midnight)?.changed).toBe(true);
    expect(daySource(dayOf('2026-12-09'), midnight)?.changed).toBe(false);
  });

  it('answers no source before the first epoch', () => {
    expect(daySource(dayOf('2026-10-31'), [OLD])).toBeNull();
  });
});

describe('baselineDays', () => {
  const epochs = [
    epoch('google_play:1:direct', '2026-10-01T00:00:00.000Z'),
    epoch('google_play:2:direct', '2026-12-01T10:00:00.000Z'),
  ];

  it('splits baseline days at the epoch and drops the straddling ones', () => {
    const days = baselineDays(dayOf('2026-12-20'), epochs);
    expect(keys(days.inEpoch)).toEqual(keysFrom('2026-12-03', '2026-12-19'));
    expect(keys(days.inherited)).toEqual(keysFrom('2026-11-22', '2026-11-30'));
  });

  it('inherits every baseline day on a changed day', () => {
    const days = baselineDays(dayOf('2026-12-02'), epochs);
    expect(days.inEpoch).toEqual([]);
    expect(keys(days.inherited)).toEqual(keysFrom('2026-11-04', '2026-11-30'));
  });

  it('treats days before the first epoch as inherited', () => {
    const days = baselineDays(dayOf('2026-12-10'), [
      epoch('google_play:1:direct', '2026-12-08T09:00:00.000Z'),
    ]);
    expect(days.inEpoch).toEqual([]);
    expect(keys(days.inherited)).toEqual(keysFrom('2026-11-12', '2026-12-07'));
  });
});

describe('searchChangeDays', () => {
  const window = keysFrom('2026-11-28', '2026-12-06').map(dayOf);
  const later = (firstSeenAt: string) => [
    OLD,
    epoch('google_play:2:direct', firstSeenAt),
  ];

  it('names no day for the first epoch of a store', () => {
    expect(searchChangeDays([OLD], window, 3)).toEqual([]);
  });

  it('names no day for a first epoch that starts inside the window', () => {
    expect(
      searchChangeDays(
        [epoch('google_play:2:direct', '2026-12-01T10:00:00.000Z')],
        window,
        3,
      ),
    ).toEqual([]);
  });

  it('names every day whose step may pair a list from before a later epoch', () => {
    expect(
      keys(searchChangeDays(later('2026-12-01T10:00:00.000Z'), window, 3)),
    ).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  });

  it('names one day less for an epoch that starts at midnight', () => {
    expect(
      keys(searchChangeDays(later('2026-12-01T00:00:00.000Z'), window, 3)),
    ).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });

  it('reaches only the day after with a gap of one day', () => {
    expect(
      keys(searchChangeDays(later('2026-12-01T10:00:00.000Z'), window, 1)),
    ).toEqual(['2026-12-01', '2026-12-02']);
  });

  it('names nothing without epochs', () => {
    expect(searchChangeDays([], window, 3)).toEqual([]);
  });
});
