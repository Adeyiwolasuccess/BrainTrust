import { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto';

const PBKDF2_ITERATIONS = 120_000;
const PBKDF2_KEYLEN = 32;
const PBKDF2_DIGEST = 'sha256';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST).toString('hex');
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number.parseInt(parts[1] ?? '', 10);
  const salt = parts[2] ?? '';
  const expectedHex = parts[3] ?? '';
  if (!Number.isFinite(iterations) || iterations < 10_000 || !salt || !expectedHex) return false;
  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = pbkdf2Sync(password, salt, iterations, expectedBuf.length, PBKDF2_DIGEST);
    if (actualBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function generateSessionToken(): { token: string; tokenHash: string } {
  const token = `bt_sess_${randomBytes(24).toString('hex')}`;
  return { token, tokenHash: hashSessionToken(token) };
}

export function generateShareSlug(): string {
  return `bt_${randomBytes(12).toString('base64url')}`;
}
