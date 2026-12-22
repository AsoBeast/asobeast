import { heapReport } from './heap-use';

const MB = 1024 * 1024;
const job = { name: 'actions', id: 'actions~ws_a' };

describe('heapReport', () => {
  it('names the job, its duration and the heap it ended with', () => {
    expect(
      heapReport(job, 12_345, { usedBytes: 210.4 * MB, limitBytes: 688 * MB }),
    ).toEqual({
      level: 'debug',
      message: 'actions #actions~ws_a took 12345ms, heap 210 of 688 MB',
    });
  });

  it.each([
    ['debug', 75],
    ['warn', 76],
  ])('reports at %s with %d percent of the limit in use', (level, percent) => {
    expect(
      heapReport(job, 1, { usedBytes: percent * MB, limitBytes: 100 * MB })
        .level,
    ).toBe(level);
  });
});
