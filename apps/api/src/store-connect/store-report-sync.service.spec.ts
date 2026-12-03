import type { AscReportSync } from './asc-report-sync.service';
import type { FunnelSpikeAlerts } from './funnel-spike-alerts.service';
import type { PlayReportSync } from './play/play-report-sync.service';
import { StoreReportSyncService } from './store-report-sync.service';
import {
  emptySummary,
  PartialSyncRetryError,
  type SyncSummary,
} from './store-sync-summary';

describe('StoreReportSyncService', () => {
  const syncing = (summary: SyncSummary | null) => {
    const spikes = { run: jest.fn().mockResolvedValue(undefined) };
    const sync = { run: jest.fn().mockResolvedValue(summary) };
    const service = new StoreReportSyncService(
      sync as unknown as AscReportSync,
      sync as unknown as PlayReportSync,
      spikes as unknown as FunnelSpikeAlerts,
    );
    return { service, spikes };
  };

  it.each(['APP_STORE', 'GOOGLE_PLAY'] as const)(
    'judges the funnel after a settled %s sync',
    async (store) => {
      const { service, spikes } = syncing(emptySummary());

      await expect(service.run(store)).resolves.toEqual(emptySummary());

      expect(spikes.run.mock.calls).toEqual([[store]]);
    },
  );

  it('waits for the retry of a partial sync', async () => {
    const { service, spikes } = syncing({ ...emptySummary(), failed: 1 });

    await expect(service.run('APP_STORE', false)).rejects.toThrow(
      PartialSyncRetryError,
    );

    expect(spikes.run).not.toHaveBeenCalled();
  });

  it('judges nothing without a connection', async () => {
    const { service, spikes } = syncing(null);

    await expect(service.run('APP_STORE')).resolves.toBeNull();

    expect(spikes.run).not.toHaveBeenCalled();
  });
});
