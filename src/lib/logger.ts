type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  event: string;
  message: string;
  context?: Record<string, unknown>;
}

const REDACT_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'token',
  'secret',
  'mfaSecret',
  'mfa_secret_enc',
  'cookie',
  'authorization',
]);

function redact(obj: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!obj) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (REDACT_KEYS.has(k)) {
      clean[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = redact(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

function writeLog(level: LogLevel, event: string, message: string, context?: Record<string, unknown>) {
  if (process.env.NODE_ENV === 'test' && level === 'debug') return;
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    message,
    context: redact(context),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else if (process.env.NODE_ENV !== 'test') {
    console.log(line);
  }
}

export const logger = {
  debug: (event: string, message: string, context?: Record<string, unknown>) =>
    writeLog('debug', event, message, context),
  info: (event: string, message: string, context?: Record<string, unknown>) =>
    writeLog('info', event, message, context),
  warn: (event: string, message: string, context?: Record<string, unknown>) =>
    writeLog('warn', event, message, context),
  error: (event: string, message: string, context?: Record<string, unknown>) =>
    writeLog('error', event, message, context),
};
