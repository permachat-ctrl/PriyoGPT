import { createHash } from 'node:crypto';
import type { Database } from '../db/database.ts';
import { ApiError } from '../errors.ts';

export async function rateLimit(
  db: Database,
  bucket: string,
  identifier: string,
  maximum: number,
  windowMs: number,
  now: number,
) {
  const key = bucket + ':' + createHash('sha256').update(identifier).digest('hex');
  const allowed = await db.transaction(async () => {
    await db.run('DELETE FROM rate_limits WHERE resets_at <= ?', now);
    const current = await db.get<{ count: number }>(
      'SELECT count FROM rate_limits WHERE key=?',
      key,
    );
    if (current && current.count >= maximum) return false;
    await db.run(
      'INSERT INTO rate_limits(key,count,resets_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1',
      key,
      now + windowMs,
    );
    return true;
  });
  if (!allowed)
    throw new ApiError(429, 'RATE_LIMITED', 'Too many attempts. Please try again later.');
}
