import { hash, verify } from '@node-rs/argon2';

const ARGON2_OPTIONS = {
  algorithm: 2, // Algorithm.Argon2id (const enum value 2; avoids isolatedModules TS2748)
  memoryCost: 19456, // 19 MiB (OWASP minimum recommendation)
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(plainText: string): Promise<string> {
  return hash(plainText, ARGON2_OPTIONS);
}

export async function verifyPassword(storedHash: string, plainText: string): Promise<boolean> {
  if (!storedHash || !plainText) return false;
  try {
    return await verify(storedHash, plainText);
  } catch {
    return false;
  }
}

export function validatePasswordStrength(
  password: string,
  role: 'SUPER_ADMIN' | 'ADMIN' | 'TEACHER' | 'STUDENT'
): { valid: boolean; message?: string } {
  const minLen = role === 'STUDENT' ? 8 : 10;
  if (password.length < minLen) {
    return { valid: false, message: `Password must be at least ${minLen} characters long.` };
  }
  if (password.length > 128) {
    return { valid: false, message: 'Password must not exceed 128 characters.' };
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      message: 'Password must include uppercase, lowercase, and numeric characters.',
    };
  }
  return { valid: true };
}
