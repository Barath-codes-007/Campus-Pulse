#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Encrypted PostgreSQL Restore & Verification Script
# Usage: BACKUP_ENCRYPTION_PASSPHRASE=... ./scripts/restore-db.sh <backup.sql.gz.enc> <target_database_url>
# ==============================================================================

BACKUP_FILE="${1:-}"
TARGET_DB_URL="${2:-${DATABASE_URL:-}}"

if [[ -z "${BACKUP_FILE}" || ! -f "${BACKUP_FILE}" ]]; then
  echo "Usage: $0 <backup.sql.gz.enc> <target_database_url>" >&2
  exit 1
fi
if [[ -z "${TARGET_DB_URL}" ]]; then
  echo "ERROR: Target database URL is required." >&2
  exit 1
fi
if [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]]; then
  echo "ERROR: BACKUP_ENCRYPTION_PASSPHRASE is required." >&2
  exit 1
fi

if [[ -f "${BACKUP_FILE}.sha256" ]]; then
  sha256sum -c "${BACKUP_FILE}.sha256"
fi

echo "Decrypting and restoring ${BACKUP_FILE}..."
openssl enc -d -aes-256-cbc -pbkdf2 -iter 250000 \
  -pass env:BACKUP_ENCRYPTION_PASSPHRASE \
  -in "${BACKUP_FILE}" \
  | gunzip \
  | psql "${TARGET_DB_URL}" --set ON_ERROR_STOP=on

echo "Restore completed. Running integrity smoke check..."
psql "${TARGET_DB_URL}" -c "SELECT COUNT(*) AS students FROM students; SELECT COUNT(*) AS audit_logs FROM audit_logs;"
