/**
 * Password hashing & constant-time verification using Web Crypto API (PBKDF2-SHA256).
 * Format: pbkdf2_sha256$<iterations>$<saltHex>$<hashHex>
 */

const HASH_PREFIX = 'pbkdf2_sha256';
const DEFAULT_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BITS = 256;

/**
 * Default built-in admin password hash (PBKDF2-SHA256, 100,000 iterations, 16-byte random salt).
 * Can be overridden at build time via VITE_DEFAULT_ADMIN_PASSWORD_HASH.
 * Plaintext password is never stored in source code or production bundles.
 */
export const DEFAULT_ADMIN_PASSWORD_HASH: string =
  (import.meta.env.VITE_DEFAULT_ADMIN_PASSWORD_HASH as string | undefined)?.trim() ||
  'pbkdf2_sha256$100000$261e5f086267d79921616647e79652f6$5f227976b6546344fe0d802e4c70769ab274a2c7a3de3f3046b67c99016062ad';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const buffer = new ArrayBuffer(hex.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Constant-time byte comparison to prevent timing side-channel leaks. */
function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export function isPasswordHashed(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  const parts = value.split('$');
  if (parts.length !== 4) return false;
  if (parts[0] !== HASH_PREFIX) return false;
  const iter = Number(parts[1]);
  if (!Number.isInteger(iter) || iter < 10_000 || iter > 1_000_000) return false;
  return hexToBytes(parts[2]) !== null && hexToBytes(parts[3]) !== null;
}

async function derivePbkdf2Bits(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBuffer = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    DERIVED_KEY_BITS
  );
  return new Uint8Array(derivedBuffer);
}

/**
 * Hash a plaintext password with a fresh cryptographically random 16-byte salt.
 * If the input is already a valid PBKDF2 hash string, returns it unchanged.
 */
export async function hashPassword(plainOrHash: string): Promise<string> {
  if (isPasswordHashed(plainOrHash)) {
    return plainOrHash;
  }
  const saltBuffer = new ArrayBuffer(SALT_BYTES);
  const salt = new Uint8Array(saltBuffer);
  crypto.getRandomValues(salt);
  const derived = await derivePbkdf2Bits(plainOrHash, salt, DEFAULT_ITERATIONS);
  return `${HASH_PREFIX}$${DEFAULT_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

/**
 * Verify a candidate plaintext password against a stored PBKDF2 hash
 * (or legacy plaintext string during transparent one-time migration).
 */
export async function verifyPassword(
  candidatePlain: string,
  storedValue?: string | null
): Promise<boolean> {
  if (!candidatePlain || !storedValue) return false;

  if (isPasswordHashed(storedValue)) {
    const [, iterStr, saltHex, expectedHex] = storedValue.split('$');
    const iterations = Number(iterStr);
    const salt = hexToBytes(saltHex);
    const expected = hexToBytes(expectedHex);
    if (!salt || !expected) return false;

    try {
      const actual = await derivePbkdf2Bits(candidatePlain, salt, iterations);
      return timingSafeEqualBytes(actual, expected);
    } catch {
      return false;
    }
  }

  // Legacy plaintext compatibility (caller should auto-migrate to PBKDF2 hash on success)
  const enc = new TextEncoder();
  return timingSafeEqualBytes(enc.encode(candidatePlain), enc.encode(storedValue));
}
