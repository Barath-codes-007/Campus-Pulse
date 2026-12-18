#!/usr/bin/env node
/**
 * Live HTTP End-to-End Smoke Test against `next start`
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';

const PORT = 3123;
const BASE_URL = `http://127.0.0.1:${PORT}`;

async function waitForHealth(logs, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      const text = await res.text();
      if (res.ok) return JSON.parse(text);
      lastErr = `HTTP ${res.status}: ${text}`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Server did not become healthy in time (${lastErr}). Logs:\n${logs.join('')}`);
}

function getCookies(res) {
  const map = {};
  for (const raw of res.headers.getSetCookie()) {
    const pair = raw.split(';')[0];
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq > 0) map[pair.slice(0, eq)] = decodeURIComponent(pair.slice(eq + 1));
  }
  return map;
}

function cookieHeader(map) {
  return Object.entries(map)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function main() {
  const logs = [];
  const nextBin = path.resolve(process.cwd(), 'node_modules/next/dist/bin/next');
  const genSecret = () => crypto.randomBytes(32).toString('hex');

  const server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      USE_EMBEDDED_PG: 'true',
      COOKIE_SECURE: 'false',
      APP_URL: BASE_URL,
      ALLOWED_ORIGINS: BASE_URL,
      SESSION_HMAC_SECRET: genSecret(),
      PASSWORD_RESET_SECRET: genSecret(),
      MFA_ENCRYPTION_KEY: genSecret(),
      GATEWAY_ATTESTATION_SECRET: genSecret(),
      CRON_SECRET: genSecret(),
    },
  });

  server.stdout.on('data', (d) => logs.push(d.toString()));
  server.stderr.on('data', (d) => logs.push(d.toString()));

  try {
    const health = await waitForHealth(logs);
    console.log('Health:', JSON.stringify(health));

    for (const p of ['/', '/student', '/admin']) {
      const r = await fetch(`${BASE_URL}${p}`);
      if (r.status !== 200) throw new Error(`${p} returned ${r.status}`);
      if (!r.headers.get('content-security-policy')) {
        throw new Error(`Missing CSP header on ${p}`);
      }
    }

    // Student Login -> Dashboard -> Mark Attendance
    const studLogin = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: BASE_URL },
      body: JSON.stringify({
        email: 'aarav.sharma@oakridge.edu',
        password: 'Student@2026',
        portal: 'student',
      }),
    });
    if (studLogin.status !== 200) throw new Error(`Student login failed: ${studLogin.status}`);
    const studCookies = getCookies(studLogin);

    const dash = await fetch(`${BASE_URL}/api/student/dashboard`, {
      headers: { Cookie: cookieHeader(studCookies) },
    });
    const dashJson = await dash.json();
    if (!dashJson.ok || !dashJson.network?.authorized) {
      throw new Error(`Student dashboard check failed: ${JSON.stringify(dashJson)}`);
    }

    // Admin Login -> Overview -> PDF Export
    const adminLogin = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: BASE_URL },
      body: JSON.stringify({
        email: 'superadmin@oakridge.edu',
        password: 'SuperAdmin@2026!',
        portal: 'admin',
      }),
    });
    if (adminLogin.status !== 200) throw new Error(`Admin login failed: ${adminLogin.status}`);
    const adminCookies = getCookies(adminLogin);

    const overview = await fetch(`${BASE_URL}/api/admin/overview`, {
      headers: { Cookie: cookieHeader(adminCookies) },
    });
    const overviewJson = await overview.json();
    if (!overviewJson.ok || overviewJson.kpis.totalStudents < 16) {
      throw new Error(`Admin overview check failed: ${JSON.stringify(overviewJson)}`);
    }

    const pdfRes = await fetch(`${BASE_URL}/api/admin/reports/export?format=pdf`, {
      headers: { Cookie: cookieHeader(adminCookies) },
    });
    if (pdfRes.status !== 200 || pdfRes.headers.get('content-type') !== 'application/pdf') {
      throw new Error(`PDF export failed: ${pdfRes.status}`);
    }

    // Concurrent 25-req burst test
    const burst = await Promise.all(
      Array.from({ length: 25 }, () => fetch(`${BASE_URL}/api/health`).then((r) => r.status))
    );
    if (burst.some((s) => s !== 200)) throw new Error('Burst health check had non-200');

    console.log('LIVE HTTP SMOKE TEST PASSED:', {
      pagesChecked: ['/', '/student', '/admin'],
      studentDashboardOk: true,
      adminOverviewStudents: overviewJson.kpis.totalStudents,
      pdfExportBytes: (await pdfRes.arrayBuffer()).byteLength,
      concurrentHealthBurst: '25/25 HTTP 200',
    });
  } finally {
    server.kill('SIGTERM');
    if (process.platform === 'win32' && server.pid) {
      spawn('taskkill', ['/pid', String(server.pid), '/f', '/t'], { stdio: 'ignore' });
    }
  }
}

main().catch((err) => {
  console.error('SMOKE TEST FAILED:', err);
  process.exit(1);
});
