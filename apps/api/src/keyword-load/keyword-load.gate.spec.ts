import { KeywordLoadBusyError } from './keyword-load.errors';
import { KeywordLoadGate, LARGE_LIST_FROM } from './keyword-load.gate';

const WAIT_MS = 1;

describe('KeywordLoadGate', () => {
  let gate: KeywordLoadGate;

  const enter = (keywords: number) =>
    gate.enter(
      { workspaceId: 'ws', keywords },
      new AbortController().signal,
      WAIT_MS,
    );

  beforeEach(() => {
    gate = new KeywordLoadGate();
  });

  it('loads the largest small lists together', async () => {
    await enter(LARGE_LIST_FROM - 1);

    await expect(enter(LARGE_LIST_FROM - 1)).resolves.toBeDefined();
  });

  it('loads the smallest large list alone', async () => {
    await enter(LARGE_LIST_FROM);

    await expect(enter(LARGE_LIST_FROM)).rejects.toBeInstanceOf(
      KeywordLoadBusyError,
    );
  });

  it('keeps small and large lists apart', async () => {
    await enter(LARGE_LIST_FROM);

    await expect(enter(LARGE_LIST_FROM - 1)).resolves.toBeDefined();
  });

  it('bounds how many small lists load together', async () => {
    for (let list = 0; list < 5; list += 1) await enter(1_000);

    await expect(enter(1_000)).rejects.toBeInstanceOf(KeywordLoadBusyError);
  });
});
