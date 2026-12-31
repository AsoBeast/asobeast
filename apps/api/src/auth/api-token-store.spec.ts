import type { PrismaService } from '../prisma/prisma.service';
import { ApiTokenStore } from './api-token-store';

const at = (second: number) =>
  new Date(`2026-12-30T10:00:${String(second).padStart(2, '0')}.000Z`);

describe('ApiTokenStore', () => {
  const findUnique = jest.fn();
  const update = jest.fn<
    Promise<unknown>,
    [{ data: { usageCount: { increment: number } } }]
  >();
  const tokens = new ApiTokenStore({
    apiToken: { findUnique, update },
  } as unknown as PrismaService);
  const written = (): number =>
    update.mock.calls
      .map(([{ data }]) => data.usageCount.increment)
      .reduce((total, uses) => total + uses, 0);

  beforeEach(() => {
    findUnique.mockReset().mockResolvedValue({ id: 'token_1' });
    update.mockReset().mockResolvedValue({});
  });

  it('reads a token once for requests that arrive together', async () => {
    const found = await Promise.all(
      Array.from({ length: 10 }, () => tokens.find('hash_1')),
    );

    expect(found).toHaveLength(10);
    expect(findUnique).toHaveBeenCalledTimes(1);

    await tokens.find('hash_1');
    expect(findUnique).toHaveBeenCalledTimes(2);
  });

  it('writes a single use with its time', async () => {
    await tokens.recordUse('token_1', at(1));

    expect(update.mock.calls).toEqual([
      [
        {
          where: { id: 'token_1' },
          data: { lastUsedAt: at(1), usageCount: { increment: 1 } },
        },
      ],
    ]);
  });

  it('adds up the uses that arrive while a write runs', async () => {
    let finish = (): void => undefined;
    update.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const first = tokens.recordUse('token_1', at(1));
    await new Promise((resolve) => setImmediate(resolve));
    const later = [2, 3, 4].map((second) =>
      tokens.recordUse('token_1', at(second)),
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(update).toHaveBeenCalledTimes(1);

    finish();
    await Promise.all([first, ...later]);

    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith({
      where: { id: 'token_1' },
      data: { lastUsedAt: at(4), usageCount: { increment: 3 } },
    });
  });

  it('counts every use of many at once and keeps two tokens apart', async () => {
    await Promise.all(
      Array.from({ length: 40 }, (_, use) =>
        tokens.recordUse(`token_${use % 2}`, at(use)),
      ),
    );

    expect(written()).toBe(40);
    expect(update.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it('lets a request through when its use could not be written', async () => {
    update.mockRejectedValueOnce(new Error('the token is gone'));

    await expect(tokens.recordUse('token_1', at(1))).resolves.toBeUndefined();
    await tokens.recordUse('token_1', at(2));

    expect(update).toHaveBeenCalledTimes(2);
  });
});
