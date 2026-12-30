import { SharedWork } from './shared-work';

describe('SharedWork', () => {
  it('gives callers of one key the work that already runs', async () => {
    const shared = new SharedWork<number>();
    const work = jest.fn<Promise<number>, []>().mockResolvedValue(1);

    await expect(
      Promise.all([shared.run('a', work), shared.run('a', work)]),
    ).resolves.toEqual([1, 1]);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('keeps nothing once the work has ended', async () => {
    const shared = new SharedWork<number>();
    const work = jest
      .fn<Promise<number>, []>()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2);

    await expect(shared.run('a', work)).resolves.toBe(1);
    await expect(shared.run('a', work)).resolves.toBe(2);
  });

  it('keeps two keys apart', async () => {
    const shared = new SharedWork<string>();

    await expect(
      Promise.all(
        ['a', 'b'].map((key) => shared.run(key, () => Promise.resolve(key))),
      ),
    ).resolves.toEqual(['a', 'b']);
  });

  it('fails every caller of a failed work and starts anew after it', async () => {
    const shared = new SharedWork<number>();
    const work = jest
      .fn<Promise<number>, []>()
      .mockRejectedValueOnce(new Error('no answer'))
      .mockResolvedValueOnce(2);

    const answers = await Promise.allSettled([
      shared.run('a', work),
      shared.run('a', work),
    ]);

    expect(answers.map(({ status }) => status)).toEqual([
      'rejected',
      'rejected',
    ]);
    await expect(shared.run('a', work)).resolves.toBe(2);
  });

  it('keeps nothing of a work that throws at once', async () => {
    const shared = new SharedWork<number>();

    await expect(
      shared.run('a', () => {
        throw new Error('refused at once');
      }),
    ).rejects.toThrow('refused at once');
    await expect(shared.run('a', () => Promise.resolve(2))).resolves.toBe(2);
  });
});
