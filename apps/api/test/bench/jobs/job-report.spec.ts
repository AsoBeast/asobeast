import { jobTable } from './job-report';
import type { JobRunResult } from './job-pass';

const totals = {
  statements: 1200,
  rows: 0,
  blocks: 0,
  blocksRead: 0,
  tempBlocks: 0,
  slowestMs: 87.6,
};

const result: JobRunResult = {
  size: 'S',
  startedAt: '2026-01-02T03:04:05.000Z',
  gitSha: 'abc1234',
  jobs: [
    {
      job: 'checks',
      activity: {
        ms: 4321.4,
        walBytes: 3 * 1024 * 1024,
        tempBytes: 0,
        peakConnections: 2,
      },
      totals,
      detail: { checks: 300, statementsPerCheck: 4 },
    },
  ],
  storeCalls: [{ store: 'APP_STORE', method: 'search', calls: 300 }],
};

describe('jobTable', () => {
  it('prints one row per job with its activity and detail', () => {
    const lines = jobTable(result).split('\n');
    expect(lines[0]).toBe('S jobs, abc1234');
    expect(lines).toContain(
      '| checks | 4321 | 1200 | 88 | 3.0 | 0.0 | 2 | checks 300, statementsPerCheck 4 |',
    );
  });

  it('prints the store calls under the table', () => {
    expect(jobTable(result)).toContain('store calls: APP_STORE search 300');
  });
});
