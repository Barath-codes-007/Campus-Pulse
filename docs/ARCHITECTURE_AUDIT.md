# CampusPulse — Repository & Security Audit Inventory

Audited prior to the 2D-to-3D visual transformation. All existing backend logic, API contracts, database migrations, authentication, authorization, network attestation, and audit controls are preserved verbatim.

## 1. Stack & Architecture
- **Framework**: Next.js 15.1.6 (App Router), React 19, TypeScript, Tailwind CSS 3.4.
- **Database**: PostgreSQL 16+ (`pg` pool) with automatic `@electric-sql/pglite` embedded fallback in local development.
- **Auth & Crypto**: `@node-rs/argon2` (Argon2id), Node `crypto` (AES-256-GCM TOTP secrets, HMAC-SHA256 gateway tokens, SHA-256 hash-chained audit logs), `ipaddr.js` (CIDR & IPv4-mapped IPv6 parsing).
- **Exports & Validation**: `zod` v4, `jspdf`, `jspdf-autotable`, `lucide-react`.
- **Testing**: `vitest` (16/16 baseline passing across 3 test files), `scripts/load-test.mjs`, `scripts/smoke-test.mjs`.

## 2. Entry Points & Portals
- `/` — Public CampusPulse landing page linking to `/student` and `/admin`.
- `/student` — Student Portal (auth gate via `LoginView` -> check-in dashboard, live Wi-Fi status, monthly calendar, leave requests, notifications, password change, CSV export).
- `/admin` — Separate Admin & Faculty Portal (role-gated `SUPER_ADMIN` / `ADMIN` / `TEACHER` -> Overview, Students, Classes, Attendance, Reports, Leaves, Networks, Security & Audit, Settings, Users & Roles).

## 3. Security Controls Verified in Source Code
| Control | Verified File | Status |
| :--- | :--- | :--- |
| Argon2id password hashing (`m=19456, t=2, p=1`) | `src/lib/security/password.ts` | Preserved |
| Opaque 256-bit sessions hashed w/ `SESSION_HMAC_SECRET` | `src/lib/auth.ts` | Preserved |
| `HttpOnly`, `SameSite=Lax`, `Secure` cookies + CSRF token header | `src/lib/auth.ts`, `src/lib/security/csrf.ts` | Preserved |
| Origin verification for mutating requests | `src/lib/security/csrf.ts` | Preserved |
| Trusted reverse proxy right-to-left `X-Forwarded-For` parsing | `src/lib/network/ip-verifier.ts` | Preserved |
| `IP_CIDR`, `GATEWAY_SIGNED_TOKEN`, `HYBRID` verification | `src/lib/network/ip-verifier.ts` | Preserved |
| Gateway attestation `jti` replay protection | `src/lib/attendance/service.ts` | Preserved |
| Server-generated timestamps & idempotency keys | `src/lib/attendance/service.ts` | Preserved |
| `UNIQUE (student_id, attendance_date)` DB constraint | `db/migrations/001_initial_schema.sql` | Preserved |
| Optional staff TOTP MFA (AES-256-GCM) + backup codes | `src/lib/security/crypto.ts` | Preserved |
| Hash-chained immutable `audit_logs` + DB triggers | `src/lib/audit.ts`, `db/migrations/002_audit_immutability_and_guards.sql` | Preserved |
| Least-privilege DB role script | `db/setup-roles.sql` | Preserved |
| Strict Content-Security-Policy (`script-src 'self'`, `font-src 'self'`, `connect-src 'self'`) | `next.config.ts` | Preserved |

## 4. Baseline Test Results
- `npm run typecheck`: Pass (0 errors)
- `npm test`: Pass (3 test files, 16/16 tests passed)

## 5. Key Architectural Constraints for Redesign
- **CSP compliance**: Fonts, 3D engine (`three`), animations (`gsap`), and illustrations must be self-hosted/bundled locally with zero external CDN requests.
- **No React 19 peer conflicts**: Build interactive 3D scenes with vanilla `three` encapsulated in clean React client components with ResizeObserver, visibility pausing, reduced-motion static rendering, WebGL fallback, and full GPU disposal.
- **Non-blocking attendance**: 3D scenes are lazily loaded and decoupled from `/api/student/attendance` and `/api/student/dashboard`. The server remains solely authoritative for presence verification.
- **Local asset note**: Blender is not installed in the build environment; architectural 3D geometry and PBR procedural textures (`CanvasTexture` albedo/roughness/bump maps) are authored directly in Three.js for lightweight, crisp, zero-network delivery.
