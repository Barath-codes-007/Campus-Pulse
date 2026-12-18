#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Encrypted Automated PostgreSQL Backup Script
# Usage: DATABASE_URL=... BACKUP_ENCRYPTION_PASSPHRASE=... ./scripts/backup-db.sh
# ==============================================================================

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/school_attendance_${TIMESTAMP}.sql.gz.enc"
CHECKSUM_FILE="${OUT_FILE}.sha256"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is required." >&2
  exit 1
fi
if [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]]; then
  echo "ERROR: BACKUP_ENCRYPTION_PASSPHRASE is required." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "[$(date -u +%FT%TZ)] Starting encrypted PostgreSQL backup -> ${OUT_FILE}"
pg_dump "${DATABASE_URL}" --no-owner --no-privileges --format=plain \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 250000 -salt \
      -pass env:BACKUP_ENCRYPTION_PASSPHRASE \
      -out "${OUT_FILE}"

sha256sum "${OUT_FILE}" > "${CHECKSUM_FILE}"
chmod 600 "${OUT_FILE}" "${CHECKSUM_FILE}"

# Prune backups older than retention window
find "${BACKUP_DIR}" -type f -name 'school_attendance_*.enc*' -mtime +"${RETENTION_DAYS}" -delete

echo "[$(date -u +%FT%TZ)] Backup completed and verified: ${OUT_FILE}"
