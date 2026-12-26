import { join } from "node:path";
import type { SecondMarket } from "./second-market.mts";

export type Persona = "operator" | "typical";
export type BenchSize = "S" | "M" | "L";
export type BenchStore = "APP_STORE" | "GOOGLE_PLAY";

export interface PageIds {
  operatorApp: string;
  operatorPlayApp: string;
  secondMarket: SecondMarket;
}

export interface ApiCounter {
  requests: number;
  bytes: number;
  paths: Record<string, number>;
}

export const BENCH_WEB_PORT = 3100;
export const BENCH_API_URL = "http://127.0.0.1:4400";
export const PERSONAS: readonly Persona[] = ["operator", "typical"];

const BENCH_PASSWORD_DEFAULT = "bench-password-1";
const BENCH_SIZES: readonly BenchSize[] = ["S", "M", "L"];
const AUTH_DIRECTORY = join(__dirname, ".auth");

export function personaEmail(persona: Persona): string {
  return `${persona}@bench.test`;
}

export function personaState(persona: Persona): string {
  return join(AUTH_DIRECTORY, `${persona}.json`);
}

export const PAGE_IDS_FILE = join(AUTH_DIRECTORY, "page-ids.json");

export function benchPassword(): string {
  return process.env.BENCH_PASSWORD || BENCH_PASSWORD_DEFAULT;
}

export function benchSize(): BenchSize {
  const size = process.env.BENCH_SIZE ?? "S";
  if (!BENCH_SIZES.includes(size as BenchSize)) {
    throw new Error(`BENCH_SIZE must be S, M or L, not ${size}`);
  }
  return size as BenchSize;
}

export function operatorAppName(store: BenchStore): string {
  const index = store === "APP_STORE" ? 0 : 1;
  return `Bench bench-${benchSize()}-op-a${index}`;
}

export async function readApiCounter(): Promise<ApiCounter> {
  const response = await fetch(`${BENCH_API_URL}/__bench/counter`);
  if (!response.ok) {
    throw new Error(`the bench api counter answered ${response.status}`);
  }
  return (await response.json()) as ApiCounter;
}

export async function resetApiCounter(): Promise<void> {
  const response = await fetch(`${BENCH_API_URL}/__bench/counter/reset`, {
    method: "POST",
  });
  if (!response.ok) {
    throw new Error(`the bench api counter reset answered ${response.status}`);
  }
}
