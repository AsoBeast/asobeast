import type { PrismaService } from '../prisma/prisma.service';
import { AccountPreferencesService } from './account-preferences.service';
import type { AccountUser } from './auth.types';

const USER = {
  id: 'usr_1',
  workspaceId: 'ws_1',
  timeZone: null,
  clockFormat: null,
  workspace: { id: 'ws_1' },
} as unknown as AccountUser;

describe('AccountPreferencesService', () => {
  const update = jest.fn();
  const service = new AccountPreferencesService({
    user: { update },
  } as unknown as PrismaService);

  beforeEach(() => {
    update.mockReset();
    update.mockResolvedValue({ ...USER, timeZone: 'Europe/Warsaw' });
  });

  it('writes exactly what the request changes on the caller row', async () => {
    const updated = await service.update(USER, {
      timeZone: 'Europe/Warsaw',
      clockFormat: null,
    });

    expect(update).toHaveBeenCalledWith({
      where: { id: 'usr_1' },
      data: { timeZone: 'Europe/Warsaw', clockFormat: null },
      include: { workspace: true },
    });
    expect(updated.timeZone).toBe('Europe/Warsaw');
  });

  it('never scopes the write by workspace or touches the session version', async () => {
    await service.update(USER, { clockFormat: '24h' });

    const [{ where, data }] = update.mock.calls[0] as [
      { where: Record<string, unknown>; data: Record<string, unknown> },
    ];
    expect(where).not.toHaveProperty('workspaceId');
    expect(data).not.toHaveProperty('sessionVersion');
    expect(data).toEqual({ clockFormat: '24h' });
  });

  it('writes nothing for an empty request and answers the user it was given', async () => {
    await expect(service.update(USER, {})).resolves.toBe(USER);
    expect(update).not.toHaveBeenCalled();
  });
});
