import { Prisma } from '@prisma/client';
import {
  isDatabaseBusy,
  isDatabaseError,
  isDatabaseUnavailable,
  isStatementCanceled,
  refuseWhenBusy,
} from './database-fault';
import { DatabaseBusyError, StatementTimeoutError } from './prisma.errors';

const known = (code: string, message: string, originalCode?: string) =>
  new Prisma.PrismaClientKnownRequestError(message, {
    code,
    clientVersion: '7.10.1',
    meta: originalCode
      ? { driverAdapterError: { cause: { originalCode } } }
      : undefined,
  });

describe('isDatabaseUnavailable', () => {
  it.each(['57P01', '57P02', '57P03', '08006', '53300'])(
    'recognizes postgres state %s',
    (state) => {
      expect(
        isDatabaseUnavailable(known('P2039', `Database error ${state}`, state)),
      ).toBe(true);
    },
  );

  it.each(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2037'])(
    'recognizes prisma connection failure %s',
    (code) => {
      expect(isDatabaseUnavailable(known(code, 'connection problem'))).toBe(
        true,
      );
    },
  );

  it('recognizes the driver dropping the connection of a killed backend', () => {
    const dropped = new Error('Connection terminated unexpectedly');

    expect(isDatabaseUnavailable(dropped)).toBe(true);
    expect(isDatabaseError(dropped)).toBe(true);
  });

  it('recognizes a transaction that could not get a connection in time', () => {
    expect(
      isDatabaseUnavailable(
        known(
          'P2028',
          'Transaction API error: Unable to start a transaction in the given time.',
        ),
      ),
    ).toBe(true);
  });

  it('keeps a transaction that outlived its timeout as an ordinary failure', () => {
    expect(
      isDatabaseUnavailable(
        known(
          'P2028',
          'Transaction API error: A query cannot be executed on an expired transaction.',
        ),
      ),
    ).toBe(false);
  });

  it('keeps a constraint violation and a foreign error as ordinary failures', () => {
    expect(isDatabaseUnavailable(known('P2002', 'unique', '23505'))).toBe(
      false,
    );
    expect(isDatabaseUnavailable(new Error('57P03'))).toBe(false);
    expect(
      isDatabaseUnavailable(
        new Error('GOOGLE_PLAY search failed: Connection terminated'),
      ),
    ).toBe(false);
    expect(isDatabaseUnavailable('57P03')).toBe(false);
  });
});

describe('isDatabaseError', () => {
  it('names every prisma client error', () => {
    expect(isDatabaseError(known('P2002', 'unique'))).toBe(true);
    expect(
      isDatabaseError(
        new Prisma.PrismaClientUnknownRequestError('boom', {
          clientVersion: '7.10.1',
        }),
      ),
    ).toBe(true);
  });

  it('leaves other errors alone', () => {
    expect(isDatabaseError(new Error('socket hang up'))).toBe(false);
    expect(isDatabaseError(undefined)).toBe(false);
  });
});

describe('isStatementCanceled', () => {
  it('recognizes a statement postgres canceled', () => {
    const canceled = known(
      'P2010',
      'Raw query failed. Code: `57014`. Message: `canceling statement due to statement timeout`',
      '57014',
    );

    expect(isStatementCanceled(canceled)).toBe(true);
    expect(isDatabaseUnavailable(canceled)).toBe(false);
  });

  it('counts a statement stopped at the request limit as a database error', () => {
    const stopped = new StatementTimeoutError(20_000, {
      cause: known('P2010', 'Raw query failed', '57014'),
    });

    expect(isDatabaseError(stopped)).toBe(true);
    expect(isDatabaseUnavailable(stopped)).toBe(false);
  });

  it.each([
    known('P2010', 'Raw query failed', '57P01'),
    known('P2002', 'Unique constraint failed'),
    new Error('canceling statement due to statement timeout'),
  ])('keeps any other failure as it is', (error) => {
    expect(isStatementCanceled(error)).toBe(false);
  });
});

describe('isDatabaseBusy', () => {
  const noFreeConnection = known(
    'P2028',
    'Transaction API error: Unable to start a transaction in the given time.',
  );
  const expired = known(
    'P2028',
    'Transaction API error: A commit cannot be executed on an expired transaction. The timeout for this transaction was 20000 ms, however 20012 ms passed since the start of the transaction.',
  );

  it.each([
    ['no connection freed in time', noFreeConnection],
    ['a transaction that outlived its timeout', expired],
  ])('recognizes %s', (_, error) => {
    expect(isDatabaseBusy(error)).toBe(true);
  });

  it.each([
    known(
      'P2028',
      'Transaction API error: Transaction already closed: A commit cannot be executed on a committed transaction.',
    ),
    known('P2028', 'Transaction API error: Transaction not found.'),
    known('P2024', 'Unable to start a transaction in the given time.'),
    new Error('Unable to start a transaction in the given time.'),
  ])('keeps any other failure as it is', (error) => {
    expect(isDatabaseBusy(error)).toBe(false);
  });

  it('counts a busy refusal as a database error and not as an outage', () => {
    const busy = new DatabaseBusyError({ cause: noFreeConnection });

    expect(isDatabaseError(busy)).toBe(true);
    expect(isDatabaseUnavailable(busy)).toBe(false);
    expect(busy.cause).toBe(noFreeConnection);
  });

  it('refuses as busy only while it serves a request', () => {
    expect(() => refuseWhenBusy(true)(expired)).toThrow(DatabaseBusyError);
    expect(() => refuseWhenBusy(false)(expired)).toThrow(expired);
  });

  it('passes any other failure through while it serves a request', () => {
    const unique = known('P2002', 'Unique constraint failed');

    expect(() => refuseWhenBusy(true)(unique)).toThrow(unique);
  });
});
