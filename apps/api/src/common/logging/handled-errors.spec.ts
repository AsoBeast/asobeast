import { Prisma } from '@prisma/client';
import type { Job } from 'bullmq';
import { reportThrough } from '../../i18n/i18n.module';
import type { ErrorTracking } from '../../observability/error-tracking.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { StoreReportSyncService } from '../../store-connect/store-report-sync.service';
import { StoreReportsWorker } from '../../store-connect/store-reports.worker';
import type { CrossTenantAccess } from '../tenancy/cross-tenant-access';
import { WorkspaceContext } from '../tenancy/workspace-context';
import { WorkspaceFanOut } from '../tenancy/workspace-fanout';
import { REDACTED } from './log-redaction';
import { useProductionLogger } from './logged-lines.fixture';

const { lines } = useProductionLogger();

const rejectedRow = () =>
  new Prisma.PrismaClientValidationError(
    '\nInvalid `prisma.user.create()` invocation:\n\n{\n  data: {\n    author: "Jane Doe",\n    passwordHash: "HASH"\n  }\n}\n\nArgument `email` is missing.',
    { clientVersion: '7.10.1' },
  );

async function failWorkspace(error: unknown): Promise<void> {
  const fanOut = new WorkspaceFanOut(
    {} as PrismaService,
    new WorkspaceContext(),
    {} as CrossTenantAccess,
  );
  await fanOut.eachOf(['ws_1'], () => {
    throw error;
  });
}

function failReportSync(error: Error): Promise<void> {
  new StoreReportsWorker({} as StoreReportSyncService, new WorkspaceContext(), {
    capture: () => undefined,
  } as unknown as ErrorTracking).onFailed(undefined as Job | undefined, error);
  return Promise.resolve();
}

function failWording(error: Error): Promise<void> {
  reportThrough({ capture: () => undefined } as unknown as ErrorTracking)({
    message: 'pl mail.verificationMessage',
    error,
  });
  return Promise.resolve();
}

beforeEach(() => {
  lines.length = 0;
});

describe.each([
  ['a workspace run', failWorkspace, 'workspace ws_1 failed'],
  ['a report sync', failReportSync, 'store report sync failed'],
  [
    'a worded message',
    failWording,
    'Worded in English because pl mail.verificationMessage failed',
  ],
])('a handled error of %s', (_source, fail, message) => {
  it('keeps a rejected row out of the line', async () => {
    await fail(rejectedRow());

    expect(JSON.stringify(lines)).not.toMatch(/Jane Doe|HASH/);
    expect(lines[0]).toMatchObject({
      msg: message,
      err: { type: 'PrismaClientValidationError' },
    });
  });

  it('keeps an email address out of the line', async () => {
    await fail(new Error('550 <jane@example.com> unknown'));

    expect(JSON.stringify(lines)).not.toContain('jane@');
    expect(lines[0].err.message).toBe(`550 <${REDACTED}> unknown`);
  });
});

describe('a handled failure that is no error', () => {
  it.each([
    ['a text', 'redis said no', 'redis said no'],
    ['an object with a message', { message: 'quota spent' }, 'quota spent'],
    ['a number', 503, '503'],
    ['null', null, 'null'],
    ['a text with a percent sign', '100%s used', '100%s used'],
    [
      'an email address',
      '550 <jane@example.com> unknown',
      `550 <${REDACTED}> unknown`,
    ],
  ])('keeps the reason of %s in the message', async (_name, thrown, reason) => {
    await failWorkspace(thrown);

    expect(lines[0].msg).toBe(`workspace ws_1 failed: ${reason}`);
    expect(lines[0].err).toBeUndefined();
  });
});
