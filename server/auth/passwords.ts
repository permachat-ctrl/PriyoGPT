import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errors.ts';

const parameters = { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };
let hashing = 0;

export function validatePassword(password: string) {
  if (
    Array.from(password).length < 8 ||
    Array.from(password).length > 128 ||
    Buffer.byteLength(password) > 512
  )
    throw new ApiError(400, 'INVALID_PASSWORD', 'Use a password with 8 to 128 characters.');
}

async function derive(password: string, salt: string): Promise<Buffer> {
  // Bounded memory use under simultaneous login/registration requests.
  if (hashing >= 2) throw new ApiError(429, 'AUTH_BUSY', 'Please wait a moment and try again.');
  hashing++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 64, parameters, (error, key) =>
        error ? reject(error) : resolve(key),
      );
    });
  } finally {
    hashing--;
  }
}

export async function hashPassword(password: string): Promise<string> {
  validatePassword(password);
  const salt = randomBytes(32).toString('hex');
  const key = await derive(password, salt);
  return 'scrypt$131072$8$1$' + salt + '$' + key.toString('hex');
}

// Unknown usernames do the same scrypt work; no empty-user fast path.
const dummy = 'scrypt$131072$8$1$' + '0'.repeat(64) + '$' + '0'.repeat(128);

export async function verifyPassword(password: string, encoded?: string): Promise<boolean> {
  const value = encoded || dummy;
  const parts = value.split('$');
  if (
    parts.length !== 6 ||
    parts.slice(0, 4).join('$') !== 'scrypt$131072$8$1' ||
    !/^[a-f0-9]{64}$/.test(parts[4]) ||
    !/^[a-f0-9]{128}$/.test(parts[5])
  )
    return false;
  const key = await derive(password, parts[4]);
  return timingSafeEqual(key, Buffer.from(parts[5], 'hex')) && Boolean(encoded);
}
