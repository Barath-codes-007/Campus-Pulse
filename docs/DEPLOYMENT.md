# Production Deployment & Operations Guide

## 1. Prerequisites
- Node.js 22 LTS
- PostgreSQL 16+ (with TLS enabled)
- Reverse proxy (Nginx / Caddy / Cloud Load Balancer) terminating HTTPS

## 2. Database Provisioning
1. Create database `school_attendance` and run migrations:
   ```bash
   DATABASE_URL="postgresql://attendance_migrator:STRONG_PW@db-host:5432/school_attendance?sslmode=require" \
   USE_EMBEDDED_PG=false \
   npm run db:migrate
   ```
2. Apply least-privilege database roles (`db/setup-roles.sql`) so the runtime application uses `attendance_app`.

## 3. Environment Configuration
Copy `.env.example` to `.env` and populate:
- `NODE_ENV=production`
- `USE_EMBEDDED_PG=false`
- `DATABASE_URL` pointing to `attendance_app` with `?sslmode=require`
- Cryptographically random 64-char hex strings (`openssl rand -hex 32`) for `SESSION_HMAC_SECRET`, `PASSWORD_RESET_SECRET`, `MFA_ENCRYPTION_KEY`, `GATEWAY_ATTESTATION_SECRET`, and `CRON_SECRET`
- `COOKIE_SECURE=true`
- `TRUSTED_PROXY_CIDRS` matching your reverse proxy IP/subnet (e.g. `127.0.0.1/32`)
- `ALLOWED_ORIGINS=https://attendance.yourschool.edu`

## 4. Docker Compose Deployment
```bash
docker compose up -d --build
```
Configure `deploy/nginx.conf` in front of port `127.0.0.1:3000` with Let's Encrypt TLS certificates.

## 5. Automated Attendance Close-Out Job
Run every 5–15 minutes via system cron, Kubernetes CronJob, or the included `attendance-scheduler` container:
```bash
curl -fsS -X POST https://attendance.yourschool.edu/api/jobs/process-attendance \
  -H "Authorization: Bearer ${CRON_SECRET}" \
  -H "Content-Type: application/json" \
  -d '{}'
```

## 6. Encrypted Backups & Restore Verification
- **Daily Encrypted Backup**:
  ```bash
  DATABASE_URL=... BACKUP_ENCRYPTION_PASSPHRASE=... ./scripts/backup-db.sh
  ```
- **Restore & Integrity Check** (test monthly against a staging database):
  ```bash
  BACKUP_ENCRYPTION_PASSPHRASE=... ./scripts/restore-db.sh ./backups/school_attendance_<ts>.sql.gz.enc "$STAGING_DATABASE_URL"
  ```
