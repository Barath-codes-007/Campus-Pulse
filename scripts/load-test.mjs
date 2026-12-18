#!/usr/bin/env node
/**
 * Concurrent Load Test Script for CampusPulse Attendance Check-In
 * Usage: BASE_URL=http://localhost:3000 CONCURRENCY=50 node scripts/load-test.mjs
 */

const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
const concurrency = Number(process.env.CONCURRENCY || 50);

async function runHealthBurst() {
  const start = Date.now();
  const requests = Array.from({ length: concurrency }, async (_, i) => {
    const t0 = Date.now();
    const res = await fetch(`${baseUrl}/api/health`);
    const latency = Date.now() - t0;
    return { idx: i, status: res.status, latency };
  });

  const results = await Promise.all(requests);
  const totalMs = Date.now() - start;
  const okCount = results.filter((r) => r.status === 200).length;
  const latencies = results.map((r) => r.latency).sort((a, b) => a - b);
  const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? 0;
  const max = latencies[latencies.length - 1] ?? 0;

  console.log(
    JSON.stringify(
      {
        target: `${baseUrl}/api/health`,
        concurrency,
        succeeded: okCount,
        failed: concurrency - okCount,
        totalDurationMs: totalMs,
        p95LatencyMs: p95,
        maxLatencyMs: max,
      },
      null,
      2
    )
  );
}

runHealthBurst().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
