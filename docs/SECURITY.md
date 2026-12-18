# Security Architecture & Threat Controls

## 1. Authentication & Session Hardening
- **Argon2id Hashing**: Passwords are hashed using `@node-rs/argon2` (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`).
- **Session Storage**: Opaque 256-bit random session tokens are SHA-256 hashed with `SESSION_HMAC_SECRET` before persistence in `user_sessions`. Cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` in production.
- **Session Rotation & Revocation**: Every login generates a fresh session; logout, password changes, credential resets, role changes, and account deactivation revoke affected sessions immediately.
- **Progressive Lockout & Rate Limiting**: `login_attempts` tracks failed attempts per email/IP, locking accounts for 5 minutes after 5 failures and 30 minutes after 10 failures, combined with in-memory sliding-window rate limits.
- **Optional Staff TOTP MFA**: RFC 6238 TOTP secrets are encrypted at rest with AES-256-GCM (`MFA_ENCRYPTION_KEY`) alongside single-use hashed recovery backup codes.

## 2. Network & Attendance Fraud Prevention
- **Trusted Reverse Proxy Parsing**: `resolveTrustedClientIp` only inspects `X-Forwarded-For` when the immediate socket peer matches `TRUSTED_PROXY_CIDRS`, walking right-to-left to stop IP spoofing.
- **Why IP Alone Doesn't Prove Physical Presence**: Public school IP / subnet matching prevents off-campus remote submissions, but cannot detect VPNs tunneled through campus or on-campus device sharing. For stronger physical-presence assurance, CampusPulse supports `GATEWAY_SIGNED_TOKEN` and `HYBRID` modes where the school's Wi-Fi NAC / captive portal issues short-lived HMAC-signed `X-School-Gateway-Attestation` tokens containing `{ gatewayId, clientIp, jti, exp }`. Replayed `jti` tokens are blocked at the database layer.
- **Server Timestamps & Idempotency**: Attendance timestamps are generated exclusively by the server (`NOW()`). Client-supplied timestamps and IPs are ignored. Database `UNIQUE (student_id, attendance_date)` and `attendance_idempotency_keys` prevent duplicate daily records even under concurrent burst retries.

## 3. Database & Audit Immutability
- **Least-Privilege Roles**: `db/setup-roles.sql` defines `attendance_app` with `UPDATE`, `DELETE`, and `TRUNCATE` revoked on `audit_logs`.
- **Database Triggers**: `db/migrations/002_audit_immutability_and_guards.sql` blocks `UPDATE`/`DELETE` on `audit_logs` and guards `attendance_records` against accidental unscoped bulk deletion.
- **Hash-Chained Audit Log**: Each `audit_logs` row stores `prev_hash` and `record_hash = SHA256(prev_hash | payload)`. Integrity can be verified at any time from **Admin → Security & Audit**.
