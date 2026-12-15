import { deleteInChunks } from './delete-in-chunks';

describe('deleteInChunks', () => {
  it('deletes until a chunk comes back short and answers the sum', async () => {
    const deleteChunk = jest
      .fn<Promise<number>, [number]>()
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(2);

    await expect(deleteInChunks(deleteChunk, 5)).resolves.toBe(12);

    expect(deleteChunk.mock.calls).toEqual([[5], [5], [5]]);
  });

  it('asks once when nothing is left to delete', async () => {
    const deleteChunk = jest.fn().mockResolvedValue(0);

    await expect(deleteInChunks(deleteChunk)).resolves.toBe(0);

    expect(deleteChunk).toHaveBeenCalledTimes(1);
  });

  it('stops at the first chunk that fails', async () => {
    const deleteChunk = jest
      .fn()
      .mockResolvedValueOnce(5)
      .mockRejectedValueOnce(new Error('connection lost'));

    await expect(deleteInChunks(deleteChunk, 5)).rejects.toThrow(
      'connection lost',
    );

    expect(deleteChunk).toHaveBeenCalledTimes(2);
  });

  it.each([0, -1, 1.5, Number.NaN])(
    'refuses a chunk of %p rows before deleting anything',
    async (limit) => {
      const deleteChunk = jest.fn();

      await expect(deleteInChunks(deleteChunk, limit)).rejects.toThrow(
        RangeError,
      );

      expect(deleteChunk).not.toHaveBeenCalled();
    },
  );
});
