# CampusPulse

**Enterprise School Attendance Platform & Interactive 3D Architectural Experience**

[![License: MIT](https://img.shields.io/badge/License-MIT-0F7655.svg)](LICENSE)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-133433.svg)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-133433.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-205684.svg)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-9E703A.svg)](https://threejs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%2B-133433.svg)](https://www.postgresql.org/)

CampusPulse pairs an **8-scene interactive 3D architectural campus experience** with a hardened, production-oriented school attendance platform featuring two independent portals (`/student` and `/admin`), server-side campus Wi-Fi verification, optional cryptographic NAC/gateway attestation, Argon2id authentication, optional TOTP MFA, role-based access control, idempotent automated absence processing, and tamper-resistant SHA-256 hash-chained audit logs.

---

## Demo & Portal Links

- **GitHub Repository:** [https://github.com/Barath-codes-007/Campus-Pulse](https://github.com/Barath-codes-007/Campus-Pulse)
- **Live Demo:** *Not publicly deployed yet* — deploy to your hosting provider (or Docker host) and add your URL here.

### Local Portal Routes (After Running `npm run dev`)

| Experience | Route | Local URL |
| :--- | :--- | :--- |
| **3D Campus Architectural Tour** | `/` | `http://localhost:3000` |
| **Student Attendance Portal** | `/student` | `http://localhost:3000/student` |
| **Admin & Faculty Console** | `/admin` | `http://localhost:3000/admin` |
| **Health Check Endpoint** | `/api/health` | `http://localhost:3000/api/health` |

> **Security Note:** Do **not** expose development demo credentials in a public production deployment. The accounts listed below are intended strictly for local evaluation.

---

## Key Features

### Interactive 3D Architectural Film (`/`)
- **8 connected scroll-driven scenes**: Aerial Campus → Campus Approach → Architectural Reveal → Interior Atrium Journey → Attendance Pulse Sculpture → Technology & Security Hash-Chain → Student Portal → Administration Panorama.
- **Cinematography rig**: Centripetal `CatmullRomCurve3` blended camera splines, photographic focal lengths (`26mm–44mm`), subtle banking, portrait mobile camera overrides, and continuous 6-mood time-of-day blending.
- **Procedural geometry & custom GLSL shaders**: Honed travertine, terrazzo, cedar louver, and water-ripple procedural PBR textures; atmospheric sky dome, volumetric sun shafts, bokeh dust motes, wireframe blueprint reveal, and animated 3D attendance/hash-chain sculptures. Zero external CDN dependencies — fully CSP-compliant.
- **Interactive controls & fallbacks**: `Free Orbit` (`OrbitControls`) exploration, raycast landmark inspection placards, manual atmosphere mood picker, `prefers-reduced-motion` static frame mode, offscreen/hidden-tab pausing, and isometric SVG fallback (`CampusIsometricSvg`) when WebGL is unavailable.

### Dual Independent Portals
- **Student Portal (`/student`)**: Split 3D sign-in gate, personalized welcome beside a live 3D status beacon vignette mirroring the server-verified network state, one-tap attendance action with idempotency tokens, monthly attendance calendar, leave requests, notifications, password change, and CSV export.
- **Admin & Faculty Console (`/admin`)**: Separate role-scoped enterprise console (`SUPER_ADMIN`, `ADMIN`, `TEACHER`) with high-density KPI analytics, 14-day attendance trends, class comparison bars, paginated student directory with CSV import/export, class & section management, audited manual corrections, daily/weekly/monthly CSV & PDF reports, leave approvals, campus network policies, security telemetry & audit-chain verification, and staff RBAC management.

### Security & Integrity Architecture
- **Authentication & Sessions**: Argon2id password hashing (`@node-rs/argon2`), opaque 256-bit session tokens hashed with `SESSION_HMAC_SECRET`, `HttpOnly` / `SameSite=Lax` / `Secure` cookies, Origin & CSRF verification, progressive login lockout, and optional RFC 6238 TOTP MFA encrypted with AES-256-GCM plus single-use recovery codes.
- **Server-Side Network Verification**: Resolves client IP safely via `TRUSTED_PROXY_CIDRS` (right-to-left `X-Forwarded-For` validation — never trusting client-supplied IPs or timestamps). Supports `IP_CIDR`, `GATEWAY_SIGNED_TOKEN`, and `HYBRID` modes with database-backed `jti` replay protection.
- **Database & Audit Immutability**: Parameterized PostgreSQL queries, `UNIQUE (student_id, attendance_date)` and idempotency keys preventing duplicates under morning rush concurrency, least-privilege DB role script (`db/setup-roles.sql`), immutable `audit_logs` triggers, and SHA-256 hash-chained audit records.
- **Automated Close-Out Engine**: Idempotent scheduled job (`scripts/run-attendance-job.ts` and `POST /api/jobs/process-attendance`) marking approved `LEAVE` records, respecting `school_holidays` and `working_days`, and closing out unverified students as `ABSENT` after each class's `close_time`.

---

## Quick Start (Local Development)

### Prerequisites
- Node.js **22 LTS** (recommended)
- npm **10+**
- Optional: PostgreSQL **16+** (defaults to embedded `@electric-sql/pglite` locally when `DATABASE_URL` is unset or `USE_EMBEDDED_PG=true`)

### Setup

```bash
# 1. Clone the repository
git clone https://github.com/Barath-codes-007/Campus-Pulse.git
cd Campus-Pulse

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env.local

# 4. Run database migrations & seed demo school data
npm run db:migrate
npm run db:seed

# 5. Start the development server
npm run dev
```

### Seeded Demo Credentials *(Local Development Only)*

| Role | Email | Password | Portal |
| :--- | :--- | :--- | :--- |
| Super Admin | `superadmin@oakridge.edu` | `SuperAdmin@2026!` | `/admin` |
| Admin | `admin@oakridge.edu` | `AdminSchool@2026!` | `/admin` |
| Teacher | `teacher@oakridge.edu` | `TeacherPass@2026!` | `/admin` |
| Student | `aarav.sharma@oakridge.edu` | `Student@2026` | `/student` |

---

## Scripts & Verification

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run typecheck` | Run TypeScript strict type checking |
| `npm test` | Run Vitest unit, security, and attendance engine test suites |
| `npm run build` | Create an optimized production build |
| `npm run start` | Start the production server |
| `npm run db:migrate` | Apply PostgreSQL / PGlite migrations |
| `npm run db:seed` | Seed realistic sample classes, students, and attendance history |
| `npm run jobs:process-attendance` | Run the automated absence/leave close-out job |
| `npm run test:load` | Execute the non-production morning-rush burst script |

```bash
npm run typecheck
npm test
npm run build
```

---

## Project Structure

```text
src/
├── app/                      # Next.js App Router pages (/, /student, /admin) & API routes
├── components/
│   ├── three/                # Modular Three.js campus world, GLSL shaders, PBR textures & scene ledger
│   ├── landing/              # 8-scene scroll choreography, Free Orbit & interactive HUD
│   ├── illustrations/        # Bespoke isometric architectural & security cutaway SVGs
│   ├── auth/                 # Split-3D login view with MFA & password reset flows
│   ├── admin/                # Enterprise admin tabs (Overview, Students, Security, Networks, etc.)
│   └── ui/                   # Design-system primitives, charts, modals & theme toggle
├── lib/                      # Auth, RBAC, audit chain, crypto, CSRF, IP verifier, DB & attendance engine
db/                           # SQL migrations & least-privilege role setup
scripts/                      # Migrate, seed, backup/restore, attendance job, load & smoke tests
tests/                        # Vitest network, security/auth & attendance concurrency test suites
docs/                         # Security, deployment, load-testing & architecture audit docs
```

---

## Documentation

- [Security Architecture & Threat Controls](docs/SECURITY.md)
- [Production Deployment & Backups Guide](docs/DEPLOYMENT.md)
- [Load-Testing Plan](docs/LOAD_TESTING.md)
- [Architecture & Preservation Audit](docs/ARCHITECTURE_AUDIT.md)
- [Design System & Visual Identity](design-system.md)

---

## License

This project is licensed under the [MIT License](LICENSE).  
Copyright © 2026 [Barath-codes-007](https://github.com/Barath-codes-007).
