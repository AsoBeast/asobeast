#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
SCRIPT="${REPO_DIR}/scripts/asobeast-backup.sh"

WORK="$(mktemp -d)"
trap 'rm -rf "${WORK}"' EXIT

CALLS="${WORK}/calls.txt"
EXPECTED_CALLS=$'pg_dump\nfull read'
RUN_LOG="${WORK}/run.txt"
BACKUPS="${WORK}/backups"

fail() {
  echo "$1" >&2
  echo "--- backup script output ---" >&2
  cat "${RUN_LOG}" >&2
  exit 1
}

mkdir -p "${WORK}/bin"
: >"${CALLS}"
echo "services: {}" >"${WORK}/compose.yml"
cat >"${WORK}/bin/docker" <<'STUB'
#!/usr/bin/env bash
case "$*" in
  *" pg_dump "*)
    echo "pg_dump" >>"${STUB_CALLS}"
    echo "PGDMP cut after the table of contents"
    ;;
  *" pg_restore --file=/dev/null")
    echo "full read" >>"${STUB_CALLS}"
    echo "pg_restore: error: could not read from input file: end of file" >&2
    exit 1
    ;;
esac
STUB
chmod +x "${WORK}/bin/docker"

if env -i \
  PATH="${WORK}/bin:${PATH}" \
  STUB_CALLS="${CALLS}" \
  BACKUP_ROOT="${BACKUPS}" \
  COMPOSE_FILE="${WORK}/compose.yml" \
  bash "${SCRIPT}" >"${RUN_LOG}" 2>&1; then
  fail "The shipped script kept an archive whose data is cut short."
fi
test "$(cat "${CALLS}")" = "${EXPECTED_CALLS}" ||
  fail "The shipped script failed before it read the whole archive."
grep --quiet "end of file" "${RUN_LOG}" ||
  fail "The shipped script rejected the archive without saying why."
test -z "$(find "${BACKUPS}" -type f)" ||
  fail "The shipped script left a file behind after it rejected the archive."
echo "    the shipped script rejects it with the reason and keeps nothing"
