interface RateBucket {
  count: number;
  resetAt: number;
}

const globalForRate = globalThis as unknown as {
  __rateBuckets?: Map<string, RateBucket>;
};

function getStore(): Map<string, RateBucket> {
  if (!globalForRate.__rateBuckets) {
    globalForRate.__rateBuckets = new Map();
  }
  return globalForRate.__rateBuckets;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const store = getStore();
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    // Opportunistic cleanup to keep memory bounded
    if (store.size > 10_000) {
      for (const [k, v] of store.entries()) {
        if (v.resetAt <= now) store.delete(k);
      }
    }
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: 0,
  };
}

export function clearRateLimitsForTest(): void {
  getStore().clear();
}
