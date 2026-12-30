export class SharedWork<T> {
  private readonly running = new Map<string, Promise<T>>();

  run(key: string, work: () => Promise<T>): Promise<T> {
    const already = this.running.get(key);
    if (already) return already;
    const started = Promise.resolve()
      .then(async () => {
        const answer = await work();
        return answer;
      })
      .finally(() => this.running.delete(key));
    this.running.set(key, started);
    return started;
  }
}
