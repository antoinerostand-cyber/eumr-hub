#!/usr/bin/env bash
# Logical backup of the whole database (schema + data, including audit and revisions).
# Usage: scripts/backup.sh [output-dir]   (reads DATABASE_OWNER_URL from .env)
# The dump contains confidential data: store it encrypted, access-controlled, never in git.
set -euo pipefail
cd "$(dirname "$0")/.."
# load .env without overriding variables already set in the environment
if [ -f .env ]; then
  while IFS='=' read -r k v; do
    [[ "$k" =~ ^[A-Z0-9_]+$ ]] || continue
    [ -z "${!k:-}" ] && export "$k=$v"
  done < .env
fi
out="${1:-backups}"
mkdir -p "$out"
chmod 700 "$out"
file="$out/eumr-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --dbname="$DATABASE_OWNER_URL" --file="$file"
chmod 600 "$file"
sha256sum "$file" > "$file.sha256"
echo "Backup written: $file"
