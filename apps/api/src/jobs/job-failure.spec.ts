import { reportFirstAndLastFailure, reportJobFailure } from './job-failure';

function jobOf(finishedOn: number | undefined) {
  return {
    name: 'check-keyword',
    queueName: 'gplay',
    finishedOn,
    data: { workspaceId: 'ws_a', keywordId: 'kw_1' },
  };
}

describe('reportJobFailure', () => {
  const capture = jest.fn();
  const error = new Error('parser broke');

  beforeEach(() => capture.mockClear());

  it('stays quiet while the retry chain still has attempts left', () => {
    reportJobFailure({ capture }, jobOf(undefined), error);

    expect(capture).not.toHaveBeenCalled();
  });

  it('reports an exhausted chain once, with no job payload', () => {
    reportJobFailure({ capture }, jobOf(1_760_000_000_000), error, {
      store: 'GOOGLE_PLAY',
    });

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(error, {
      transaction: 'check-keyword',
      tags: { job: 'check-keyword', queue: 'gplay', store: 'GOOGLE_PLAY' },
    });
    expect(JSON.stringify(capture.mock.calls)).not.toContain('kw_1');
  });

  it('reports a failure that carries no job at all', () => {
    reportJobFailure({ capture }, undefined, error);

    expect(capture).toHaveBeenCalledWith(error, { tags: {} });
  });
});

describe('reportFirstAndLastFailure', () => {
  const job = (attemptsMade: number, finishedOn?: number) => ({
    name: 'flush-alerts',
    queueName: 'alerts',
    attemptsMade,
    finishedOn,
  });

  it.each([
    [1, undefined, 1],
    [2, undefined, 0],
    [8, undefined, 0],
    [9, Date.now(), 1],
    [1, Date.now(), 1],
  ])(
    'reports a job after attempt %i that finished at %s %i times',
    (attemptsMade, finishedOn, reports) => {
      const tracking = { capture: jest.fn() };

      reportFirstAndLastFailure(
        tracking,
        job(attemptsMade, finishedOn),
        new Error('no database'),
      );

      expect(tracking.capture).toHaveBeenCalledTimes(reports);
    },
  );

  it('reports a job BullMQ can no longer name once', () => {
    const tracking = { capture: jest.fn() };

    reportFirstAndLastFailure(tracking, undefined, new Error('stalled'));

    expect(tracking.capture).toHaveBeenCalledTimes(1);
  });
});
