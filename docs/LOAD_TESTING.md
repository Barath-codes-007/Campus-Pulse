# Realistic Load-Testing Plan

## Objectives
Validate morning bell-rush concurrency when 1,000–2,500 students connect to school Wi-Fi and mark attendance within a 5-minute window (~15–50 requests/second with spikes up to 200 concurrent submissions).

## Test Scenarios
1. **Steady Morning Rush**: 500 students authenticating and submitting `POST /api/student/attendance` over 120 seconds.
   - Expected: `p95 < 250ms`, `0` 5xx responses, `0` duplicate `attendance_records`.
2. **Simultaneous Bell Burst**: 200 concurrent requests hitting `/api/student/attendance` simultaneously.
   - Expected: `pg.Pool` (`DB_POOL_MAX=25`) queues cleanly without connection exhaustion; DB retry handles any transient lock contention.
3. **Double-Tap / Retry Storm**: 50 concurrent identical requests for the same student with the same `Idempotency-Key` and without `Idempotency-Key`.
   - Expected: Exactly 1 row created in `attendance_records`; remaining requests receive deterministic `201` (idempotent replay) or `409 ALREADY_MARKED`.
4. **Auto Close-Out Scale Test**: Running `processAutomaticAttendance()` across 2,500 active students.
   - Expected: Completes in `< 1.5s` inside a single set-based SQL transaction (`INSERT ... SELECT ... ON CONFLICT DO NOTHING`).

## Running the Included Burst Script
```bash
BASE_URL=http://localhost:3000 CONCURRENCY=100 npm run test:load
```

For full multi-user authenticated k6 testing, install `k6` and target `/api/auth/login` followed by `/api/student/attendance` with unique `Idempotency-Key` headers per virtual user.
