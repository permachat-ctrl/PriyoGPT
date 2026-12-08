import { createApp } from '../../server/app.ts';
import { loadConfig } from '../../server/config.ts';
import { generationFixture } from './generation-fixture.ts';

// Browser tests use a disposable in-memory database and never load .env.
const app = await createApp(
  {
    ...loadConfig({ PUBLIC_ORIGIN: 'http://127.0.0.1:4173', API_REQUESTS_PER_MINUTE: '10000' }),
    databasePath: ':memory:',
  },
  { generation: generationFixture() },
);
await app.listen({ host: '127.0.0.1', port: 3002 });
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    void app.close();
  });
