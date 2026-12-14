import { API_TOKEN_PREFIX } from '@asobeast/shared';
import type { Persona } from './sizes';

export const BENCH_PASSWORD_DEFAULT = 'bench-password-1';
export const BENCH_TOKEN = `${API_TOKEN_PREFIX}${'b'.repeat(48)}`;
export const BENCH_TOKEN_DIGEST =
  'e1e246282e386fa418841c923e72c25bfa5b08404023facfd1df8c8b1910421d';
export const BASE_OWNER_EMAIL = 'base-owner@bench.test';

export function personaEmail(persona: Persona): string {
  return `${persona}@bench.test`;
}

export function lightOwnerEmail(index: number): string {
  return `owner-${index}@bench.test`;
}

export function benchPassword(): string {
  return process.env.BENCH_PASSWORD || BENCH_PASSWORD_DEFAULT;
}
