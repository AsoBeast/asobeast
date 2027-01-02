import { Logger } from '@nestjs/common';
import { ReplyError, type Redis } from 'ioredis';
import { emptyActionRun } from '../actions/actions.generator';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { ErrorTracking } from '../observability/error-tracking.service';
import { FailFastRedis } from '../redis/fail-fast-redis';
import {
  InterruptedActionRunError,
  ScheduledActionRun,
} from './scheduled-action-run';
import type { WorkspaceActionRun } from './workspace-action-run';

const RedisReplyError = ReplyError as new (message: string) => Error;

const DATE = '2026-12-20';
const TWO_DAYS_SECONDS = 2 * 24 * 60 * 60;
const RAN = { ...emptyActionRun(), opened: 3 };

describe('ScheduledActionRun', () => {
  const marks = new Map<string, string>();
  const set = jest.fn((key: string, value: string) => {
    const before = marks.get(key) ?? null;
    if (before === null) marks.set(key, value);
    return Promise.resolve(before);
  });
  const del = jest.fn((key: string) =>
    Promise.resolve(marks.delete(key) ? 1 : 0),
  );
  const run = jest.fn();
  const capture = jest.fn();
  const workspace = new WorkspaceContext();
  const startProcess = () =>
    new ScheduledActionRun(
      new FailFastRedis({ set, del } as unknown as Redis),
      { run } as unknown as WorkspaceActionRun,
      workspace,
      { capture } as unknown as ErrorTracking,
    );
  let scheduled = startProcess();
  const runIn = (workspaceId: string, date = DATE) =>
    workspace.run(workspaceId, () => scheduled.run(date));

  beforeEach(() => {
    marks.clear();
    set.mockClear();
    del.mockClear();
    capture.mockReset();
    run.mockReset().mockResolvedValue(RAN);
    jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
  });

  afterEach(() => jest.restoreAllMocks());

  it('marks a workspace while its actions run and clears the mark after', async () => {
    run.mockImplementation(() => {
      expect(marks.size).toBe(1);
      return Promise.resolve(RAN);
    });

    await expect(runIn('ws_one')).resolves.toEqual(RAN);

    expect(set).toHaveBeenCalledWith(
      expect.stringContaining(`${DATE}:ws_one`),
      expect.any(String),
      'EX',
      TWO_DAYS_SECONDS,
      'NX',
      'GET',
    );
    expect(marks.size).toBe(0);
  });

  it('skips and reports a workspace whose run ended the process', async () => {
    run.mockReturnValueOnce(new Promise(() => undefined));
    void runIn('ws_one');
    await new Promise((resolve) => setImmediate(resolve));
    scheduled = startProcess();

    await expect(runIn('ws_one')).resolves.toEqual(emptyActionRun());

    expect(run).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(
      new InterruptedActionRunError('ws_one', DATE),
    );
    await expect(runIn('ws_two')).resolves.toEqual(RAN);
    await expect(runIn('ws_one', '2026-12-21')).resolves.toEqual(RAN);
  });

  it('skips it again when a later job of the day comes to it', async () => {
    marks.set(`asobeast:action-run:${DATE}:ws_one`, '1');

    await runIn('ws_one');
    await runIn('ws_one');

    expect(run).not.toHaveBeenCalled();
  });

  it('runs again when only its own mark could not be cleared', async () => {
    del.mockRejectedValueOnce(new Error('READONLY replica'));

    await expect(runIn('ws_one')).resolves.toEqual(RAN);
    await expect(runIn('ws_one')).resolves.toEqual(RAN);

    expect(run).toHaveBeenCalledTimes(2);
    expect(capture).not.toHaveBeenCalled();
    expect(marks.size).toBe(0);
  });

  it('tries a workspace again after an error it survived', async () => {
    run.mockRejectedValueOnce(new Error('statement stopped'));

    await expect(runIn('ws_one')).rejects.toThrow('statement stopped');
    await expect(runIn('ws_one')).resolves.toEqual(RAN);

    expect(capture).not.toHaveBeenCalled();
  });

  it.each([
    ['cannot be reached', new Error('Connection is closed.')],
    ['answers with an error', new RedisReplyError('NOAUTH required')],
  ])('runs without a mark while redis %s', async (_case, failure) => {
    set.mockRejectedValueOnce(failure);
    del.mockRejectedValueOnce(failure);

    await expect(runIn('ws_one')).resolves.toEqual(RAN);
    expect(capture).not.toHaveBeenCalled();
  });
});
