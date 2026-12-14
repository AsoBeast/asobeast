import { type ChildProcess, execFile, spawn } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

export interface DatabaseHold {
  release(): Promise<void>;
}

export const FAULT_EXPECTED_MAX_REQUESTS = 2;

const LOCK_APPLICATION = "bench-lock";
const POLL_MS = 200;
const LOCK_WAIT_MS = 10_000;
const COMPOSE_FILE = resolve(__dirname, "../../..", "docker-compose.bench.yml");

function benchDatabase(): string {
  const name = URL.parse(process.env.DATABASE_URL ?? "")?.pathname.slice(1);
  if (!name?.endsWith("_bench") || name.includes("/")) {
    throw new Error(
      "the fault case needs DATABASE_URL to name the bench database",
    );
  }
  return name;
}

const PSQL = () => [
  "compose",
  "-f",
  COMPOSE_FILE,
  "exec",
  "-T",
  "postgres",
  "psql",
  "-U",
  "asobeast",
  "-d",
  benchDatabase(),
];

const run = promisify(execFile);

async function scalar(sql: string): Promise<number> {
  const { stdout } = await run("docker", [...PSQL(), "-Atc", sql]);
  return Number(stdout.trim());
}

const delay = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

async function lockGranted(): Promise<boolean> {
  const granted = await scalar(
    `SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a USING (pid)
     WHERE a.application_name = '${LOCK_APPLICATION}'
       AND l.mode = 'AccessExclusiveLock' AND l.granted`,
  );
  return granted === 1;
}

async function terminate(holder: ChildProcess): Promise<void> {
  try {
    await scalar(
      `SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity
       WHERE application_name = '${LOCK_APPLICATION}'`,
    );
  } finally {
    holder.kill();
  }
}

export async function holdTable(table: string): Promise<DatabaseHold> {
  const holder = spawn(
    "docker",
    [
      ...PSQL(),
      "-c",
      `SET application_name = '${LOCK_APPLICATION}'; BEGIN; LOCK TABLE "${table}" IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(120);`,
    ],
    { stdio: "ignore" },
  );
  let spawnFailure: Error | undefined;
  holder.once("error", (error) => {
    spawnFailure = error;
  });
  const release = () => terminate(holder);
  const deadline = Date.now() + LOCK_WAIT_MS;
  try {
    while (!(await lockGranted())) {
      if (spawnFailure) throw spawnFailure;
      if (Date.now() > deadline) {
        throw new Error(`could not lock ${table} within ${LOCK_WAIT_MS} ms`);
      }
      await delay(POLL_MS);
    }
  } catch (error) {
    await release().catch(() => undefined);
    throw error;
  }
  return { release };
}

export function backendsWaiting(): Promise<number> {
  return scalar(
    `SELECT count(*) FROM pg_stat_activity
     WHERE datname = current_database() AND state = 'active'
       AND wait_event_type = 'Lock' AND query LIKE '%"KeywordRanking"%'
       AND application_name <> '${LOCK_APPLICATION}'`,
  );
}
