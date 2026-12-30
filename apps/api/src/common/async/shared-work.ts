export class SharedWork<T> {
  private readonly running = new Map<string, Promise<T>>();

  run(key: string, work: () => Promise<T>): Promise<T> {
    const already = this.running.get(key);
    if (already) return already;
    const started = this.finish(key, work);
    this.running.set(key, started);
    return started;
  }

  private async finish(key: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } finally {
      this.running.delete(key);
    }
  }
}
