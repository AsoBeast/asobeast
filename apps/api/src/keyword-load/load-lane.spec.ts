import { getEventListeners } from 'node:events';
import { KeywordLoadBusyError } from './keyword-load.errors';
import { type EndLoad, LoadLane } from './load-lane';

const WAIT_MS = 1_000;

const stays = () => new AbortController().signal;

describe('LoadLane', () => {
  let started: string[];

  const enter = (
    lane: LoadLane,
    workspaceId: string,
    keywords: number,
    left = stays(),
  ): Promise<EndLoad> =>
    lane.enter({ workspaceId, keywords }, left, WAIT_MS).then((end) => {
      started.push(workspaceId);
      return end;
    });

  const settle = () => jest.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    jest.useFakeTimers();
    started = [];
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts loads together while they fit', async () => {
    const lane = new LoadLane(100);

    void enter(lane, 'a', 60);
    void enter(lane, 'b', 40);
    void enter(lane, 'c', 1);
    await settle();

    expect(started).toEqual(['a', 'b']);
  });

  it('runs a load above the budget alone', async () => {
    const lane = new LoadLane(100);
    const end = await enter(lane, 'a', 500);
    void enter(lane, 'b', 1);
    await settle();
    expect(started).toEqual(['a']);

    end();
    await settle();

    expect(started).toEqual(['a', 'b']);
  });

  it('gives the next turn to another workspace', async () => {
    const lane = new LoadLane(100);
    const first = await enter(lane, 'a', 60);
    await enter(lane, 'a', 40);
    void enter(lane, 'a', 60);
    void enter(lane, 'b', 60);

    first();
    await settle();

    expect(started).toEqual(['a', 'a', 'b']);
  });

  it('takes turns between workspaces when loads run one by one', async () => {
    const lane = new LoadLane(1);
    let end = await enter(lane, 'a', 500);
    const waiting = ['a', 'a', 'b'].map((workspaceId) =>
      enter(lane, workspaceId, 500),
    );

    for (const next of [waiting[2], waiting[0], waiting[1]]) {
      end();
      end = await next;
    }

    expect(started).toEqual(['a', 'b', 'a', 'a']);
  });

  it('serves the workspace that waited longest for a turn first', async () => {
    const lane = new LoadLane(1);
    let end = await enter(lane, 'a', 500);
    const [secondA, thirdA, b, secondB, c] = ['a', 'a', 'b', 'b', 'c'].map(
      (workspaceId) => enter(lane, workspaceId, 500),
    );

    for (const next of [b, c, secondA, secondB, thirdA]) {
      end();
      end = await next;
    }

    expect(started).toEqual(['a', 'b', 'c', 'a', 'b', 'a']);
  });

  it('lets a waiting load go before one that comes later', async () => {
    const lane = new LoadLane(100);
    const end = await enter(lane, 'a', 90);
    void enter(lane, 'b', 100);
    void enter(lane, 'c', 5);
    await settle();
    expect(started).toEqual(['a']);

    end();
    await settle();

    expect(started).toEqual(['a', 'b']);
  });

  describe('with a share for each workspace', () => {
    it('lets another workspace pass one that loads its share', async () => {
      const lane = new LoadLane(100, 40);
      const end = await enter(lane, 'a', 40);
      void enter(lane, 'a', 10);
      void enter(lane, 'b', 40);
      await settle();
      expect(started).toEqual(['a', 'b']);

      end();
      await settle();

      expect(started).toEqual(['a', 'b', 'a']);
    });

    it('runs a load above the share when its workspace loads nothing else', async () => {
      const lane = new LoadLane(100, 40);
      const end = await enter(lane, 'a', 90);
      void enter(lane, 'a', 5);
      await settle();
      expect(started).toEqual(['a']);

      end();
      await settle();

      expect(started).toEqual(['a', 'a']);
    });

    it('keeps a load that waits for room ahead of a later one', async () => {
      const lane = new LoadLane(100, 60);
      const end = await enter(lane, 'a', 60);
      void enter(lane, 'a', 60);
      void enter(lane, 'b', 60);
      void enter(lane, 'c', 10);
      await settle();
      expect(started).toEqual(['a']);

      end();
      await settle();

      expect(started).toEqual(['a', 'b', 'c']);
    });

    it('starts the next load of a workspace when one of its own gives up', async () => {
      const lane = new LoadLane(100, 40);
      await enter(lane, 'a', 30);
      const client = new AbortController();
      const givesUp = expect(
        enter(lane, 'a', 20, client.signal),
      ).rejects.toBeInstanceOf(KeywordLoadBusyError);
      void enter(lane, 'a', 10);
      await settle();
      expect(started).toEqual(['a']);

      client.abort();
      await givesUp;
      await settle();

      expect(started).toEqual(['a', 'a']);
    });
  });

  it('counts an ended load once', async () => {
    const lane = new LoadLane(100);
    const end = await enter(lane, 'a', 100);
    end();
    await enter(lane, 'b', 100);

    end();
    void enter(lane, 'c', 100);
    await settle();

    expect(started).toEqual(['a', 'b']);
  });

  it('refuses a load that waited too long and moves on', async () => {
    const lane = new LoadLane(100);
    const end = await enter(lane, 'a', 100);
    const refused = expect(enter(lane, 'b', 100)).rejects.toBeInstanceOf(
      KeywordLoadBusyError,
    );

    await jest.advanceTimersByTimeAsync(WAIT_MS);
    await refused;
    void enter(lane, 'c', 100);
    end();
    await settle();

    expect(started).toEqual(['a', 'c']);
  });

  it('lets the next load in when the one before it gives up', async () => {
    const lane = new LoadLane(100);
    await enter(lane, 'a', 90);
    const client = new AbortController();
    const givesUp = expect(
      enter(lane, 'b', 100, client.signal),
    ).rejects.toBeInstanceOf(KeywordLoadBusyError);
    void enter(lane, 'c', 10);

    client.abort();
    await givesUp;
    await settle();

    expect(started).toEqual(['a', 'c']);
  });

  it('leaves nothing behind on a signal that many loads share', async () => {
    const lane = new LoadLane(100);
    const shared = stays();
    const end = await enter(lane, 'a', 100, shared);
    const waited = enter(lane, 'b', 100, shared);
    const refused = expect(
      enter(lane, 'c', 100, shared),
    ).rejects.toBeInstanceOf(KeywordLoadBusyError);

    end();
    await waited;
    await jest.advanceTimersByTimeAsync(WAIT_MS);
    await refused;

    expect(getEventListeners(shared, 'abort')).toHaveLength(0);
  });

  it('starts a load that fits although its client left', async () => {
    const lane = new LoadLane(100);

    await enter(lane, 'a', 100, AbortSignal.abort());

    expect(started).toEqual(['a']);
  });

  it('drops a load whose client left before or while it waits', async () => {
    const lane = new LoadLane(100);
    const end = await enter(lane, 'a', 100);
    const client = new AbortController();
    const waiting = expect(
      enter(lane, 'b', 100, client.signal),
    ).rejects.toBeInstanceOf(KeywordLoadBusyError);
    client.abort();
    await waiting;
    await expect(enter(lane, 'c', 1, client.signal)).rejects.toBeInstanceOf(
      KeywordLoadBusyError,
    );

    end();
    await settle();

    expect(started).toEqual(['a']);
    expect(jest.getTimerCount()).toBe(0);
  });
});
