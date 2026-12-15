import { BENCH_API_PORT_DEFAULT, startBenchApp } from './bench-app';
import { requestCounter } from './request-counter';

async function main(): Promise<void> {
  const port = Number(process.env.BENCH_API_PORT ?? BENCH_API_PORT_DEFAULT);
  const counter = requestCounter();
  const bench = await startBenchApp({
    beforeInit: (app) => app.use(counter.middleware),
  });
  await bench.app.listen(port, '127.0.0.1');
  process.stdout.write(`bench api listening on ${port}\n`);
  const stop = () => {
    bench.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
