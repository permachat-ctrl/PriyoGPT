import Fastify, { type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import { Readable } from 'node:stream';
import type { Config } from './config.ts';
import { Database } from './db/database.ts';
import { AuthService, publicUser } from './auth/service.ts';
import { CreditService } from './credits/service.ts';
import { ConversationService } from './conversations/service.ts';
import { toMicro } from './credits/amounts.ts';
import { models, type ModelId } from './models/catalog.ts';
import { ApiError } from './errors.ts';
import { rateLimit } from './security/rate-limit.ts';
import {
  idParams,
  modelSchema,
  object,
  passwordSchema,
  text,
  usernameSchema,
} from './security/schemas.ts';
import { loadGenerationRuntime, type GenerationRuntime } from './generation/runtime.ts';
import { GenerationService, type GenerateInput } from './generation/service.ts';
import { createStaticHandler } from './static.ts';

export async function createApp(
  config: Config,
  options: {
    db?: Database;
    now?: () => number;
    generation?: GenerationRuntime;
    logger?: boolean;
  } = {},
) {
  const db =
    options.db ||
    (await Database.open({
      path: config.databasePath,
      url: config.databaseUrl,
      authToken: config.databaseAuthToken,
    }));
  const now = options.now || Date.now;
  const logLevel = options.logger
    ? config.logLevel === 'silent'
      ? 'info'
      : config.logLevel
    : config.logLevel;
  const trustProxy =
    typeof config.trustProxy === 'number'
      ? (_address: string, hop: number) => hop < (config.trustProxy as number)
      : config.trustProxy;
  const app = Fastify({
    logger:
      logLevel === 'silent'
        ? false
        : {
            level: logLevel,
            redact: [
              'req.headers.cookie',
              'req.headers["x-csrf-token"]',
              'req.headers.authorization',
            ],
          },
    trustProxy,
    bodyLimit: 32 * 1024,
    requestTimeout: 15000,
    connectionTimeout: 15000,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  });
  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: config.production ? [] : null,
      },
    },
    hsts: config.production ? { maxAge: 31536000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
  const auth = new AuthService(db, config, now);
  const credits = new CreditService(db, config, now);
  const conversations = new ConversationService(db, now);
  const runtime = options.generation || loadGenerationRuntime({});
  const generation = new GenerationService(db, credits, runtime, now);
  const running = new Set<AbortController>();
  app.addHook('preClose', async () => {
    for (const controller of running) controller.abort();
  });
  const cookieName = config.production ? '__Host-priyogpt_session' : 'priyogpt_session';
  const cookieOptions = {
    path: '/',
    httpOnly: true,
    secure: config.production,
    sameSite: 'strict' as const,
    maxAge: config.sessionLifetimeMs / 1000,
  };
  const principal = async (request: FastifyRequest, mutate = false) => {
    const identity = await auth.authenticate(request.cookies[cookieName]);
    if (mutate) auth.csrf(identity, request.headers['x-csrf-token']);
    return identity;
  };

  app.addHook('onRequest', async (request, reply) => {
    const requestPath = request.url.split('?')[0] || '/';
    const isApi = requestPath === '/api' || requestPath.startsWith('/api/');
    if (!isApi) return;
    reply.header('Cache-Control', 'no-store');
    if (requestPath === '/api/health') return;
    await rateLimit(db, 'api', request.ip, config.apiRequestsPerMinute, 60000, now());
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      if (request.headers.origin !== config.origin)
        throw new ApiError(
          403,
          'INVALID_ORIGIN',
          'This request did not come from the application.',
        );
      if (!request.headers['content-type']?.toLowerCase().startsWith('application/json'))
        throw new ApiError(415, 'JSON_REQUIRED', 'Send this request as JSON.');
    }
  });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ApiError)
      return reply.code(error.status).send({ error: { code: error.code, message: error.message } });
    if (
      typeof error === 'object' &&
      error !== null &&
      ('validation' in error ||
        ('statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500))
    )
      return reply
        .code(
          'statusCode' in error && typeof error.statusCode === 'number' ? error.statusCode : 400,
        )
        .send({
          error: { code: 'INVALID_REQUEST', message: 'Check the request fields and try again.' },
        });
    // Provider messages, SQL details, passwords and stack traces never enter client responses.
    return reply.code(500).send({
      error: {
        code: 'SERVER_ERROR',
        message: 'The request could not be completed. Please try again.',
      },
    });
  });
  const handleStatic = config.serveStatic ? createStaticHandler(config.staticDir) : null;
  app.setNotFoundHandler((request, reply) => {
    if (handleStatic && handleStatic(request, reply)) return;
    return reply
      .code(404)
      .send({ error: { code: 'NOT_FOUND', message: 'This endpoint is not available.' } });
  });
  app.addHook('onClose', async () => {
    if (!options.db) db.close();
  });

  app.get('/api/health', async () => ({ status: 'ok' }));
  app.get('/api/models', async () => ({ models, generationAvailable: runtime.enabled }));
  app.get('/api/auth/session', async (request) => {
    try {
      const identity = await principal(request);
      return { user: publicUser(identity.user), csrfToken: identity.session.csrf_token };
    } catch (error) {
      if (error instanceof ApiError && error.code === 'AUTH_REQUIRED')
        return { user: null, csrfToken: null };
      throw error;
    }
  });

  for (const action of ['register', 'login'] as const) {
    app.post<{ Body: { username: string; password: string } }>(
      '/api/auth/' + action,
      { schema: { body: object({ username: usernameSchema, password: passwordSchema }) } },
      async (request, reply) => {
        await rateLimit(
          db,
          action + ':ip',
          request.ip,
          action === 'register' ? 5 : 10,
          action === 'register' ? 3600000 : 900000,
          now(),
        );
        await rateLimit(
          db,
          action + ':username',
          request.body.username.toLowerCase(),
          10,
          900000,
          now(),
        );
        const user = await auth[action](request.body.username, request.body.password);
        const session = await auth.createSession(user, request.cookies[cookieName]);
        reply.setCookie(cookieName, session.token, cookieOptions);
        return reply
          .code(action === 'register' ? 201 : 200)
          .send({ user: session.user, csrfToken: session.csrfToken });
      },
    );
  }
  for (const action of ['logout', 'logout-all'] as const) {
    app.post('/api/auth/' + action, { schema: { body: object({}) } }, async (request, reply) => {
      const identity = await principal(request, true);
      if (action === 'logout') await auth.logout(identity);
      else await auth.logoutAll(identity);
      reply.clearCookie(cookieName, {
        path: '/',
        secure: config.production,
        httpOnly: true,
        sameSite: 'strict',
      });
      return { ok: true };
    });
  }
  app.post<{ Body: { currentPassword: string; newPassword: string } }>(
    '/api/auth/password',
    { schema: { body: object({ currentPassword: passwordSchema, newPassword: passwordSchema }) } },
    async (request, reply) => {
      const identity = await principal(request, true);
      await rateLimit(db, 'password-change', identity.user.id, 5, 900000, now());
      const session = await auth.changePassword(
        identity,
        request.body.currentPassword,
        request.body.newPassword,
      );
      reply.setCookie(cookieName, session.token, cookieOptions);
      return { user: session.user, csrfToken: session.csrfToken };
    },
  );

  app.get('/api/usage', async (request) => credits.summary((await principal(request)).user.id));
  app.get('/api/usage/history', async (request) => ({
    requests: await credits.history((await principal(request)).user.id),
  }));
  app.post<{ Body: { userId: string; credits: string; reason: string; idempotencyKey: string } }>(
    '/api/admin/allocations',
    {
      schema: {
        body: object({
          userId: text(1, 80),
          credits: { ...text(1, 20), pattern: '^(0|[1-9][0-9]{0,9})(\\.[0-9]{1,6})?$' },
          reason: text(1, 200),
          idempotencyKey: { ...text(16, 80), pattern: '^[A-Za-z0-9-]+$' },
        }),
      },
    },
    async (request) => {
      const identity = await principal(request, true);
      if (identity.user.role !== 'admin')
        throw new ApiError(403, 'FORBIDDEN', 'Administrator access is required.');
      return credits.allocate(
        identity.user.id,
        request.body.userId,
        toMicro(request.body.credits),
        request.body.reason,
        request.body.idempotencyKey,
      );
    },
  );

  app.get('/api/conversations', async (request) => ({
    conversations: await conversations.list((await principal(request)).user.id),
  }));
  app.post<{ Body: { title: string; model: ModelId } }>(
    '/api/conversations',
    { schema: { body: object({ title: text(1, 100), model: modelSchema }) } },
    async (request, reply) => {
      const identity = await principal(request, true);
      return reply
        .code(201)
        .send(await conversations.create(identity.user.id, request.body.title, request.body.model));
    },
  );
  app.get<{ Params: { id: string } }>(
    '/api/conversations/:id',
    { schema: { params: idParams } },
    async (request) => conversations.load((await principal(request)).user.id, request.params.id),
  );
  app.patch<{ Params: { id: string }; Body: { title?: string; model?: ModelId } }>(
    '/api/conversations/:id',
    {
      schema: {
        params: idParams,
        body: { ...object({ title: text(1, 100), model: modelSchema }, []), minProperties: 1 },
      },
    },
    async (request) =>
      conversations.update(
        (await principal(request, true)).user.id,
        request.params.id,
        request.body,
      ),
  );
  app.delete<{ Params: { id: string } }>(
    '/api/conversations/:id',
    { schema: { params: idParams, body: object({}) } },
    async (request) => {
      await conversations.delete((await principal(request, true)).user.id, request.params.id);
      return { ok: true };
    },
  );
  app.post<{ Params: { id: string }; Body: { content: string } }>(
    '/api/conversations/:id/messages',
    { schema: { params: idParams, body: object({ content: text(1, 20000) }) } },
    async (request, reply) =>
      reply
        .code(201)
        .send(
          await conversations.appendUserMessage(
            (await principal(request, true)).user.id,
            request.params.id,
            request.body.content,
          ),
        ),
  );

  const identifier = { ...text(1, 80), pattern: '^[A-Za-z0-9-]+$' };
  app.post<{ Body: GenerateInput }>(
    '/api/generate',
    {
      schema: {
        body: object({
          requestId: identifier,
          conversationId: identifier,
          model: modelSchema,
          message: object({ id: identifier, content: text(1, 20000) }),
        }),
      },
    },
    async (request, reply) => {
      const identity = await principal(request, true);
      await rateLimit(db, 'generation', identity.user.id, 12, 60000, now());
      const controller = new AbortController();
      running.add(controller);
      const close = () => {
        if (!reply.raw.writableFinished) controller.abort();
      };
      reply.raw.on('close', close);
      request.raw.socket.setTimeout?.(0);
      const iterator = generation.stream(identity.user.id, request.body, controller.signal);
      try {
        // Preserve ordinary HTTP errors for authentication, setup and gateway failures before streaming.
        const first = await iterator.next();
        const stream = async function* () {
          try {
            if (!first.done) yield 'data: ' + JSON.stringify(first.value) + '\n\n';
            for await (const event of iterator) yield 'data: ' + JSON.stringify(event) + '\n\n';
          } catch (error) {
            if (!controller.signal.aborted)
              yield 'data: ' +
                JSON.stringify({
                  type: 'error',
                  code: error instanceof ApiError ? error.code : 'AI_STREAM_INTERRUPTED',
                  message:
                    error instanceof ApiError
                      ? error.message
                      : 'The AI connection was interrupted. Please try again.',
                }) +
                '\n\n';
          } finally {
            controller.abort();
            await iterator.return(undefined);
            running.delete(controller);
            reply.raw.off('close', close);
          }
        };
        const body = Readable.from(stream());
        body.once('close', () => {
          controller.abort();
          void iterator
            .return(undefined)
            .catch(() => {})
            .finally(() => {
              running.delete(controller);
              reply.raw.off('close', close);
            });
        });
        return reply
          .header('Content-Type', 'text/event-stream; charset=utf-8')
          .header('X-Accel-Buffering', 'no')
          .send(body);
      } catch (error) {
        controller.abort();
        await iterator.return(undefined);
        running.delete(controller);
        reply.raw.off('close', close);
        throw error;
      }
    },
  );
  return app;
}
