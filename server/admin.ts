import { randomUUID } from 'node:crypto';
import { loadConfig } from './config.ts';
import { Database } from './db/database.ts';
import { normalizeUsername } from './auth/service.ts';

const username = process.argv[2];
if (!username) throw new Error('Usage: npm run admin:promote -- <existing-username>');
const config = loadConfig();
const db = await Database.open({
  path: config.databasePath,
  url: config.databaseUrl,
  authToken: config.databaseAuthToken,
});
try {
  await db.transaction(async () => {
    const user = await db.get<{ id: string }>(
      'SELECT id FROM users WHERE canonical_username=?',
      normalizeUsername(username).canonical,
    );
    if (!user) throw new Error('Create the account before promoting it.');
    await db.run("UPDATE users SET role='admin' WHERE id=?", user.id);
    await db.run(
      'INSERT INTO audit_events VALUES(?,?,?,?,?)',
      randomUUID(),
      user.id,
      'admin_promoted_by_operator',
      user.id,
      Date.now(),
    );
  });
  process.stdout.write('The existing account now has administrator access.\n');
} finally {
  db.close();
}
