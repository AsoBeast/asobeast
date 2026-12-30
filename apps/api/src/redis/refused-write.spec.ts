import { refusedWriteOf } from './refused-write';

describe('refusedWriteOf', () => {
  it.each([
    ['OOM', "OOM command not allowed when used memory > 'maxmemory'."],
    [
      'OOM',
      "OOM command not allowed when used memory > 'maxmemory'. script: d96ca626, on @user_script:217.",
    ],
    ['NOREPLICAS', 'NOREPLICAS Not enough good replicas to write.'],
    ['READONLY', "READONLY You can't write against a read only replica."],
    [
      'MISCONF',
      'MISCONF Redis is configured to save RDB snapshots, but it is unable to persist to disk.',
    ],
    [
      'OOM',
      'Failed to add repeatable job for next iteration: OOM command not allowed',
    ],
  ])('reads %s from %s', (reply, message) => {
    expect(refusedWriteOf(new Error(message))).toBe(reply);
  });

  it.each([
    new Error('WRONGTYPE Operation against a key holding the wrong kind'),
    new Error('NOAUTH Authentication required.'),
    new Error('NOSCRIPT No matching script. Please use EVAL.'),
    new Error('Missing lock for job 1. moveToFinished'),
    new Error('connect ECONNREFUSED 127.0.0.1:6379'),
    new Error(''),
    'OOM command not allowed',
    null,
  ])('reads nothing from another error: %s', (error) => {
    expect(refusedWriteOf(error)).toBeUndefined();
  });
});
