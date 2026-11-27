#!/usr/bin/env bash
# Restore a backup into a FRESH database created by `npm run db:setup -- --drop`.
# Usage: scripts/restore.sh backups/eumr-YYYYmmddTHHMMSSZ.dump
# Roles are recreated by db:setup; grants and RLS policies are part of the dump.
# Do NOT run migrations first: the dump contains the schema and schema_migrations.
set -euo pipefail
cd "$(dirname "$0")/.."
# load .env without overriding variables already set in the environment
if [ -f .env ]; then
  while IFS='=' read -r k v; do
    [[ "$k" =~ ^[A-Z0-9_]+$ ]] || continue
    [ -z "${!k:-}" ] && export "$k=$v"
  done < .env
fi
dump="${1:?path to .dump file}"
sha256sum -c "$dump.sha256"
pg_restore --no-owner --role="$(node -e 'console.log(new URL(process.env.DATABASE_OWNER_URL).username)')" \
  --dbname="$DATABASE_OWNER_URL" --exit-on-error "$dump"
echo "Restore complete. Verify with: npm run import (dry-run) and the test checklist in docs/operations.md"
