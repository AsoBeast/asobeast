#!/usr/bin/env bash
set -euo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)/scripts/asobeast-backup.sh"
WORK="$(mktemp -d)"
trap 'rm -rf "${WORK}"' EXIT
mkdir -p "${WORK}/bin"

cat >"${WORK}/bin/docker" <<'STUB'
#!/usr/bin/env bash
case "$*" in
  *pg_dump*) echo "PGDMP truncated" ;;
  *"pg_restore --list"*) cat >/dev/null ;;
  *pg_restore*) cat >/dev/null; echo "pg_restore: error: could not read from input file: end of file" >&2; exit 1 ;;
esac
STUB
chmod +x "${WORK}/bin/docker"
echo "services: {}" >"${WORK}/compose.yml"

if PATH="${WORK}/bin:${PATH}" BACKUP_ROOT="${WORK}/backups" COMPOSE_FILE="${WORK}/compose.yml" bash "${SCRIPT}" >/dev/null 2>&1; then
  echo "The script accepted an archive that only its table of contents could vouch for." >&2
  exit 1
fi
if [ -n "$(find "${WORK}/backups" -name 'asobeast-*.dump' 2>/dev/null)" ]; then
  echo "The script kept an archive that failed the full read." >&2
  exit 1
fi
echo "ok"
