import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * PIN and password hashing for member credentials.
 *
 * PINs are only four digits, so the salt is mandatory and the comparison is
 * constant-time. A four-digit PIN is not strong authentication on its own; it is
 * backed by FailedPinAttempts and LockedUntil on dbo.Users, which the login
 * route must enforce.
 */

const SALT_BYTES = 16;
const KEY_BYTES = 64;
const HASH_ALGORITHM = 'scrypt';

/** Fresh random salt, hex-encoded to fit dbo.Users.PinSalt nvarchar(64). */
export function newSaltHex(): string {
  return randomBytes(SALT_BYTES).toString('hex');
}

/** Derives a hex hash for the given secret and salt, to fit nvarchar(200). */
export function deriveHash(secret: string, saltHex: string): string {
  return scryptSync(secret, saltHex, KEY_BYTES).toString('hex');
}

/**
 * Verifies a secret against a stored hash.
 *
 * Returns false rather than throwing on a malformed stored value, so a bad row
 * fails the login instead of crashing the route.
 */
export function verifyHash(secret: string, saltHex: string, expectedHash: string): boolean {
  if (!secret || !saltHex || !expectedHash) return false;

  try {
    const actual = Buffer.from(deriveHash(secret, saltHex), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch (verifyError) {
    console.error('Hash verification failed:', verifyError);
    return false;
  }
}

/** True when the account is currently locked out. */
export function isLockedOut(lockedUntil: Date | null | undefined): boolean {
  if (!lockedUntil) return false;
  return lockedUntil.getTime() > Date.now();
}

export { HASH_ALGORITHM };
