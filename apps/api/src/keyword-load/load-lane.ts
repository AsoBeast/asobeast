import { KeywordLoadBusyError } from './keyword-load.errors';

export interface KeywordLoad {
  workspaceId: string;
  keywords: number;
}

export type EndLoad = () => void;

interface Waiter {
  load: KeywordLoad;
  start: () => void;
}

const fitsBeside = (
  running: readonly KeywordLoad[],
  { keywords }: KeywordLoad,
  limit: number,
): boolean =>
  running.length === 0 ||
  running.reduce((total, load) => total + load.keywords, keywords) <= limit;

export class LoadLane {
  private readonly running = new Set<KeywordLoad>();
  private readonly waiting = new Set<Waiter>();
  private readonly servedAt = new Map<string, number>();
  private turns = 0;

  constructor(
    private readonly budget: number,
    private readonly share = budget,
  ) {}

  enter(
    load: KeywordLoad,
    left: AbortSignal,
    waitMs: number,
  ): Promise<EndLoad> {
    if (!this.waitsBehind(load) && this.fits(load)) {
      return Promise.resolve(this.start(load));
    }
    if (left.aborted) return Promise.reject(new KeywordLoadBusyError());
    return this.wait(load, left, waitMs);
  }

  private wait(
    load: KeywordLoad,
    left: AbortSignal,
    waitMs: number,
  ): Promise<EndLoad> {
    return new Promise((resolve, reject) => {
      const leaveQueue = () => {
        clearTimeout(timer);
        left.removeEventListener('abort', refuse);
        this.waiting.delete(waiter);
      };
      const refuse = () => {
        leaveQueue();
        reject(new KeywordLoadBusyError());
        this.startWaiting();
      };
      const waiter: Waiter = {
        load,
        start: () => {
          leaveQueue();
          resolve(this.start(load));
        },
      };
      const timer = setTimeout(refuse, waitMs);
      left.addEventListener('abort', refuse);
      this.waiting.add(waiter);
    });
  }

  private start(load: KeywordLoad): EndLoad {
    this.running.add(load);
    this.turns += 1;
    this.servedAt.set(load.workspaceId, this.turns);
    return () => {
      this.running.delete(load);
      this.startWaiting();
    };
  }

  private startWaiting(): void {
    let next = this.next();
    while (next && this.fits(next.load)) {
      next.start();
      next = this.next();
    }
  }

  private waitsBehind({ workspaceId }: KeywordLoad): boolean {
    return this.firstOfEach().has(workspaceId) || this.next() !== undefined;
  }

  private firstOfEach(): Map<string, Waiter> {
    const first = new Map<string, Waiter>();
    for (const waiter of this.waiting) {
      const { workspaceId } = waiter.load;
      if (!first.has(workspaceId)) first.set(workspaceId, waiter);
    }
    return first;
  }

  private next(): Waiter | undefined {
    const lastTurn = ({ load }: Waiter) =>
      this.servedAt.get(load.workspaceId) ?? 0;
    return [...this.firstOfEach().values()]
      .filter(({ load }) => this.withinShare(load))
      .sort((a, b) => lastTurn(a) - lastTurn(b))[0];
  }

  private withinShare(load: KeywordLoad): boolean {
    const own = [...this.running].filter(
      ({ workspaceId }) => workspaceId === load.workspaceId,
    );
    return fitsBeside(own, load, this.share);
  }

  private fits(load: KeywordLoad): boolean {
    return (
      this.withinShare(load) && fitsBeside([...this.running], load, this.budget)
    );
  }
}
