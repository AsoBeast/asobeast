import { Queue } from 'bullmq';
import { LocalizationCapturePending } from './localization-capture-pending';

const APP = { id: 'app-1', country: 'pl' };

function pendingWith(states: Record<string, string>) {
  const getJob = jest.fn((jobId: string) =>
    Promise.resolve(
      jobId in states
        ? { getState: () => Promise.resolve(states[jobId]) }
        : undefined,
    ),
  );
  const queue = { getJob } as unknown as Queue;
  return { pending: new LocalizationCapturePending(queue), getJob };
}

describe('LocalizationCapturePending', () => {
  it('answers true while the home market capture waits', async () => {
    const { pending, getJob } = pendingWith({
      'localizations~app-1~pl': 'delayed',
    });

    await expect(pending.inHomeMarket(APP)).resolves.toBe(true);
    expect(getJob).toHaveBeenCalledWith('localizations~app-1~pl');
  });

  it('answers true while the home market capture runs', async () => {
    const { pending } = pendingWith({ 'localizations~app-1~pl': 'active' });

    await expect(pending.inHomeMarket(APP)).resolves.toBe(true);
  });

  it('answers false once the home market capture failed for good', async () => {
    const { pending } = pendingWith({ 'localizations~app-1~pl': 'failed' });

    await expect(pending.inHomeMarket(APP)).resolves.toBe(false);
  });

  it('ignores a capture queued for another market', async () => {
    const { pending } = pendingWith({ 'localizations~app-1~de': 'waiting' });

    await expect(pending.inHomeMarket(APP)).resolves.toBe(false);
  });
});
