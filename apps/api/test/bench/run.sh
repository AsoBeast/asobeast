#!/usr/bin/env bash
set -euo pipefail

export DATABASE_URL="${DATABASE_URL:-postgresql://asobeast:asobeast@localhost:5434/asobeast_bench}"
export BENCH_SIZE="${BENCH_SIZE:-S}"

pnpm --filter api run bench:check-database
pnpm run bench:stack
pnpm --filter api run db:deploy
pnpm --filter api run bench:seed
pnpm --filter api run bench:routes
