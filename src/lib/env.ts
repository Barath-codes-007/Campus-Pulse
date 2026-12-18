import crypto from 'node:crypto';

const isProd = process.env.NODE_ENV === 'production';

// Ephemeral dev-only secret generated per-process if env vars are unset in non-production
const globalForSecrets = globalThis as unknown as {
  __devEphemeralSecrets?: Record<string, string>;
};

function getSecret(name: string, minBytes = 32): string {
  const val = process.env[name];
  if (val && val.length >= minBytes) {
    return val;
  }
  if (isProd) {
    throw new Error(`Missing or weak required production secret: ${name}`);
  }
  if (!globalForSecrets.__devEphemeralSecrets) {
    globalForSecrets.__devEphemeralSecrets = {};
  }
  if (!globalForSecrets.__devEphemeralSecrets[name]) {
    // Deterministic within a single dev process, never hardcoded in source
    globalForSecrets.__devEphemeralSecrets[name] = crypto
      .createHash('sha256')
      .update(`${process.cwd()}:${name}:dev-only-key`)
      .digest('hex');
  }
  return globalForSecrets.__devEphemeralSecrets[name];
}

export const env = {
  get nodeEnv() {
    return process.env.NODE_ENV ?? 'development';
  },
  get isProd() {
    return process.env.NODE_ENV === 'production';
  },
  get isTest() {
    return process.env.NODE_ENV === 'test';
  },
  get appUrl() {
    return process.env.APP_URL ?? 'http://localhost:3000';
  },
  get allowedOrigins(): string[] {
    const raw = process.env.ALLOWED_ORIGINS ?? process.env.APP_URL ?? 'http://localhost:3000';
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  },
  get databaseUrl() {
    return process.env.DATABASE_URL ?? '';
  },
  get useEmbeddedPg() {
    if (process.env.USE_EMBEDDED_PG === 'true') return true;
    if (process.env.USE_EMBEDDED_PG === 'false') return false;
    return !process.env.DATABASE_URL;
  },
  get embeddedPgDir() {
    return process.env.EMBEDDED_PG_DIR ?? '.data/pglite';
  },
  get dbPoolMax() {
    return Number(process.env.DB_POOL_MAX ?? 25);
  },
  get dbSslRejectUnauthorized() {
    return process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';
  },
  get sessionSecret() {
    return getSecret('SESSION_HMAC_SECRET');
  },
  get passwordResetSecret() {
    return getSecret('PASSWORD_RESET_SECRET');
  },
  get mfaEncryptionKey() {
    return getSecret('MFA_ENCRYPTION_KEY');
  },
  get gatewayAttestationSecret() {
    return getSecret('GATEWAY_ATTESTATION_SECRET');
  },
  get cronSecret() {
    return getSecret('CRON_SECRET');
  },
  get sessionTtlMinutes() {
    return Math.max(15, Number(process.env.SESSION_TTL_MINUTES ?? 480));
  },
  get adminSessionTtlMinutes() {
    return Math.max(15, Number(process.env.ADMIN_SESSION_TTL_MINUTES ?? 120));
  },
  get cookieSecure() {
    if (process.env.COOKIE_SECURE === 'true') return true;
    if (process.env.COOKIE_SECURE === 'false') return false;
    return isProd;
  },
  get trustedProxyCidrs(): string[] {
    const raw = process.env.TRUSTED_PROXY_CIDRS ?? '127.0.0.1/32,::1/128';
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  },
  get allowLocalhostSchoolNet() {
    return !isProd && process.env.ALLOW_LOCALHOST_SCHOOL_NET === 'true';
  },
};
