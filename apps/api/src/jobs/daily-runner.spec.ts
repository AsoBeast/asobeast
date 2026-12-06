import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env';
import { DailyRunLedger } from './daily-run-ledger';
import { DailyRunner } from './daily-runner';
import { PipelineService } from './pipeline.service';

describe('DailyRunner', () => {
  const due = new Date('2026-12-07T05:00:00.000Z');
  const early = new Date('2026-12-07T01:00:00.000Z');
  const summary = { apps: 1, keywords: 2, categories: 0, reviews: 1 };

  const build = () => {
    const ledger = {
      claim: jest.fn().mockResolvedValue(true),
      markFannedOut: jest.fn().mockResolvedValue(undefined),
      markCompleted: jest.fn().mockResolvedValue(undefined),
    };
    const pipeline = {
      scheduleDaily: jest.fn().mockResolvedValue({ summary, failure: null }),
    };
    const config = { get: jest.fn().mockReturnValue('0 3 * * *') };
    const runner = new DailyRunner(
      config as unknown as ConfigService<Env, true>,
      ledger as unknown as DailyRunLedger,
      pipeline as unknown as PipelineService,
    );
    return { runner, ledger, pipeline };
  };

  it('does nothing before the day reached its slot', async () => {
    const { runner, ledger, pipeline } = build();

    await runner.run('job-1', early);

    expect(ledger.claim).not.toHaveBeenCalled();
    expect(pipeline.scheduleDaily).not.toHaveBeenCalled();
  });

  it('does nothing when another job holds the day', async () => {
    const { runner, ledger, pipeline } = build();
    ledger.claim.mockResolvedValue(false);

    await runner.run('job-1', due);

    expect(ledger.claim).toHaveBeenCalledWith('2026-12-07', 'job-1', due);
    expect(pipeline.scheduleDaily).not.toHaveBeenCalled();
  });

  it('fans out the day it claimed and records the fan out', async () => {
    const { runner, ledger, pipeline } = build();

    await runner.run('job-1', due);

    expect(pipeline.scheduleDaily).toHaveBeenCalledWith('2026-12-07');
    expect(ledger.markFannedOut).toHaveBeenCalledWith(
      '2026-12-07',
      expect.any(Date),
    );
  });

  it('records the fan out before it rejects with a workspace failure', async () => {
    const { runner, ledger, pipeline } = build();
    const failure = new Error('workspace ws_one failed');
    pipeline.scheduleDaily.mockResolvedValue({ summary, failure });

    await expect(runner.run('job-1', due)).rejects.toBe(failure);
    expect(ledger.markFannedOut).toHaveBeenCalledTimes(1);
  });

  it('records no fan out when nothing was added', async () => {
    const { runner, ledger, pipeline } = build();
    pipeline.scheduleDaily.mockRejectedValue(new Error('redis unavailable'));

    await expect(runner.run('job-1', due)).rejects.toThrow('redis unavailable');
    expect(ledger.markFannedOut).not.toHaveBeenCalled();
  });

  it('records the completion of the day the flow carries', async () => {
    const { runner, ledger } = build();

    await runner.complete('2026-12-07');

    expect(ledger.markCompleted).toHaveBeenCalledWith(
      '2026-12-07',
      expect.any(Date),
    );
  });
});
