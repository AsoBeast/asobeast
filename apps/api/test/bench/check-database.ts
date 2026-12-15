import { assertBenchDatabase } from './bench-database';

try {
  assertBenchDatabase(process.env.DATABASE_URL);
} catch (error: unknown) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
}
