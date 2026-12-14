import { Prisma } from '@prisma/client';
import { DatabaseBusyError, StatementTimeoutError } from './prisma.errors';

const CONNECTION_FAILURES: ReadonlySet<string> = new Set([
  'P1001',
  'P1002',
  'P1008',
  'P1017',
  'P2024',
  'P2037',
]);
const TRANSACTION_API_ERROR = 'P2028';
const NO_FREE_CONNECTION = 'Unable to start a transaction';
const EXPIRED_TRANSACTION = 'cannot be executed on an expired transaction';
const UNAVAILABLE_STATE = /^(08|57P0[123]$|53300$)/;
const DROPPED_CONNECTION = /^Connection terminated/;
const QUERY_CANCELED = '57014';

export function isDatabaseError(error: unknown): boolean {
  return (
    error instanceof StatementTimeoutError ||
    error instanceof DatabaseBusyError ||
    (error instanceof Error &&
      (error.name.startsWith('PrismaClient') ||
        DROPPED_CONNECTION.test(error.message)))
  );
}

export function isDatabaseUnavailable(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return error instanceof Error && DROPPED_CONNECTION.test(error.message);
  }
  if (error.code === TRANSACTION_API_ERROR) {
    return error.message.includes(NO_FREE_CONNECTION);
  }
  return (
    CONNECTION_FAILURES.has(error.code) ||
    UNAVAILABLE_STATE.test(postgresStateOf(error))
  );
}

export function isDatabaseBusy(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === TRANSACTION_API_ERROR &&
    (error.message.includes(NO_FREE_CONNECTION) ||
      error.message.includes(EXPIRED_TRANSACTION))
  );
}

export function refuseWhenBusy(servesRequest: boolean) {
  return (error: unknown): never => {
    if (servesRequest && isDatabaseBusy(error)) {
      throw new DatabaseBusyError({ cause: error });
    }
    throw error;
  };
}

export function isStatementCanceled(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    postgresStateOf(error) === QUERY_CANCELED
  );
}

function postgresStateOf(error: Prisma.PrismaClientKnownRequestError): string {
  const adapterError = error.meta?.driverAdapterError as
    { cause?: { originalCode?: string } } | undefined;
  return adapterError?.cause?.originalCode ?? '';
}
