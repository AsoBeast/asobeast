import { ConflictException, NotFoundException } from '@nestjs/common';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import type {
  AppLocalizationsService,
  StoreImportFollow,
} from '../keywords/app-localizations.service';
import { STORE_IMPORT_NEEDED } from '../keywords/keyword-field-managed';
import { KeywordFieldImportService } from './keyword-field-import.service';
import type { StoreReportQueue } from './store-report-queue';

type Follow = (appId: string) => Promise<StoreImportFollow>;

const build = (
  follow: Follow,
  enqueue = jest.fn().mockResolvedValue(true),
  requireImportConnection = jest.fn().mockResolvedValue(undefined),
) => {
  const stopImport = jest.fn().mockResolvedValue(undefined);
  const followMock = jest.fn(follow);
  const localizations = {
    follow: followMock,
    stopImport,
    requireImportConnection,
  } as unknown as AppLocalizationsService;
  const reports = { enqueue } as unknown as StoreReportQueue;
  const workspace = {
    require: () => 'ws_1',
  } as unknown as WorkspaceContext;
  return {
    service: new KeywordFieldImportService(localizations, reports, workspace),
    stopImport,
    enqueue,
    follow: followMock,
  };
};

describe('KeywordFieldImportService.startMany', () => {
  it('starts every available app and queues one sync for them all', async () => {
    const { service, enqueue } = build(() => Promise.resolve('started'));

    await expect(service.startMany(['a', 'b'])).resolves.toEqual({
      started: ['a', 'b'],
      skipped: [],
    });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith('ws_1', 'APP_STORE');
  });

  it('skips a following or refused app and queues nothing when none started', async () => {
    const { service, enqueue } = build((appId) =>
      appId === 'gone'
        ? Promise.reject(new NotFoundException('App gone not found'))
        : Promise.resolve('following'),
    );

    await expect(service.startMany(['kept', 'gone'])).resolves.toEqual({
      started: [],
      skipped: [
        { appId: 'kept', reason: 'following' },
        { appId: 'gone', reason: 'notEligible' },
      ],
    });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('refuses up front and follows nothing when no active connection exists', async () => {
    const { service, follow, stopImport, enqueue } = build(
      () => Promise.resolve('started'),
      undefined,
      jest.fn().mockRejectedValue(new ConflictException(STORE_IMPORT_NEEDED)),
    );

    await expect(service.startMany(['a', 'b'])).rejects.toThrow(
      STORE_IMPORT_NEEDED,
    );
    expect(follow).not.toHaveBeenCalled();
    expect(stopImport).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('stops the apps it started when the connection refuses a later one', async () => {
    const { service, stopImport, enqueue } = build((appId) =>
      appId === 'first'
        ? Promise.resolve('started')
        : Promise.reject(new ConflictException(STORE_IMPORT_NEEDED)),
    );

    await expect(service.startMany(['first', 'second'])).rejects.toThrow(
      STORE_IMPORT_NEEDED,
    );
    expect(stopImport).toHaveBeenCalledWith('first');
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('stops every started app when the sync cannot be queued', async () => {
    const { service, stopImport } = build(
      () => Promise.resolve('started'),
      jest.fn().mockRejectedValue(new Error('redis is down')),
    );

    await expect(service.startMany(['a', 'b'])).rejects.toThrow(
      'redis is down',
    );
    expect(stopImport.mock.calls).toEqual([['a'], ['b']]);
  });
});
