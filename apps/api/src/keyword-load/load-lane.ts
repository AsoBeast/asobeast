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

export class LoadLane {
  private readonly running = new Set<KeywordLoad>();
  private readonly waiting = new Set<Waiter>();
  private readonly servedAt = new Map<string, number>();
  private turns = 0;

  constructor(private readonly budget: number) {}

  enter(
    load: KeywordLoad,
    left: AbortSignal,
    waitMs: number,
  ): Promise<EndLoad> {
    if (this.waiting.size === 0 && this.fits(load)) {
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

  private next(): Waiter | undefined {
    const lastTurn = ({ load }: Waiter) =>
      this.servedAt.get(load.workspaceId) ?? 0;
    return [...this.waiting].sort((a, b) => lastTurn(a) - lastTurn(b))[0];
  }

  private fits({ keywords }: KeywordLoad): boolean {
    if (this.running.size === 0) return true;
    const loading = [...this.running].reduce(
      (total, load) => total + load.keywords,
      keywords,
    );
    return loading <= this.budget;
  }
}
