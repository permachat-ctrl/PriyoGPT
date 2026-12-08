import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { loadGenerationRuntime } from './generation/runtime.ts';

const config = loadConfig();
const generation = loadGenerationRuntime();
const app = await createApp(config, { generation, logger: config.production });
await app.listen({ host: config.host, port: config.port });
process.stdout.write(
  'PriyoGPT server is listening on http://' +
    config.host +
    ':' +
    config.port +
    '. AI requests are ' +
    (generation.enabled ? 'enabled' : 'disabled') +
    ' (provider: ' +
    generation.config.provider +
    ', key: ' +
    (generation.config.apiKey ? 'configured' : 'missing') +
    ', static: ' +
    (config.serveStatic ? 'enabled' : 'disabled') +
    ').\n',
);
let closing = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (closing) return;
    closing = true;
    void app.close().then(() => {
      process.exitCode = 0;
    });
  });
}
