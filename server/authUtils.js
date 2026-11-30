import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SCRYPT_PREFIX = 'scrypt';
const SCRYPT_KEYLEN = 64;
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

/**
 * Check whether a stored password already uses scrypt format.
 */
export function isHashedPassword(stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  return parts.length === 3 && parts[0] === SCRYPT_PREFIX && parts[1].length >= 16 && parts[2].length === SCRYPT_KEYLEN * 2;
}

/**
 * Hash a plaintext password with a random 16-byte salt using Node's crypto.scryptSync.
 */
export function hashPassword(plainPassword) {
  const pwd = String(plainPassword ?? '');
  if (!pwd) {
    throw new Error('Kata sandi tidak boleh kosong');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pwd, salt, SCRYPT_KEYLEN).toString('hex');
  return `${SCRYPT_PREFIX}$${salt}$${derived}`;
}

/**
 * Verify a candidate password against a stored scrypt hash.
 * Uses constant-time comparison to prevent timing side-channels.
 */
export function verifyPassword(plainPassword, storedPassword) {
  if (typeof plainPassword !== 'string' || typeof storedPassword !== 'string') {
    return false;
  }
  if (!isHashedPassword(storedPassword)) {
    return false;
  }
  const [, salt, hashHex] = storedPassword.split('$');
  const expectedBuf = Buffer.from(hashHex, 'hex');
  const actualBuf = crypto.scryptSync(plainPassword, salt, SCRYPT_KEYLEN);
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

const secretCache = new Map();

/**
 * Resolve or generate a stable per-environment HMAC signing secret stored next to the SQLite DB.
 */
export function getAuthSecret(dbPath) {
  if (process.env.PTBAS_AUTH_SECRET && process.env.PTBAS_AUTH_SECRET.length >= 16) {
    return process.env.PTBAS_AUTH_SECRET;
  }
  const cacheKey = dbPath || '__default__';
  if (secretCache.has(cacheKey)) {
    return secretCache.get(cacheKey);
  }
  let secretFilePath = null;
  if (dbPath && dbPath !== ':memory:') {
    secretFilePath = path.join(path.dirname(path.resolve(dbPath)), '.auth-secret');
    try {
      if (fs.existsSync(secretFilePath)) {
        const existing = fs.readFileSync(secretFilePath, 'utf8').trim();
        if (existing.length >= 32) {
          secretCache.set(cacheKey, existing);
          return existing;
        }
      }
      const generated = crypto.randomBytes(32).toString('hex');
      fs.mkdirSync(path.dirname(secretFilePath), { recursive: true });
      fs.writeFileSync(secretFilePath, generated, { encoding: 'utf8', mode: 0o600 });
      secretCache.set(cacheKey, generated);
      return generated;
    } catch {
      // Fall back to process-local ephemeral secret if filesystem is read-only
    }
  }
  const ephemeral = crypto.randomBytes(32).toString('hex');
  secretCache.set(cacheKey, ephemeral);
  return ephemeral;
}

/**
 * Issue a signed Bearer token containing userId, role, email, and expiration timestamp.
 */
export function signAuthToken(user, dbPath, ttlMs = TOKEN_TTL_MS) {
  const secret = getAuthSecret(dbPath);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'PTBAS' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      iat: Date.now(),
      exp: Date.now() + ttlMs,
    })
  ).toString('base64url');
  const data = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

/**
 * Verify a Bearer token signature and expiration. Returns decoded payload or null.
 */
export function verifyAuthToken(token, dbPath) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const secret = getAuthSecret(dbPath);
  const expectedSig = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded || !decoded.sub || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
