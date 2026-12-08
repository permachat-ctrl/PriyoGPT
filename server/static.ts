import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';

const mimeTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function safeResolve(root: string, pathname: string): string | null {
  if (pathname.includes('\0')) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const stripped = decoded.replace(/^\/+/, '');
  const candidate = resolve(root, stripped);
  const rel = relative(root, candidate);
  if (rel.startsWith('..') || rel.includes('..' + '\\') || rel.includes('../')) return null;
  return candidate;
}

function sendFile(reply: FastifyReply, filePath: string, cacheControl: string) {
  const ext = extname(filePath).toLowerCase();
  const contentType = mimeTypes[ext] || 'application/octet-stream';
  return reply
    .header('Content-Type', contentType)
    .header('Cache-Control', cacheControl)
    .send(createReadStream(filePath));
}

export function createStaticHandler(staticDir: string) {
  const root = resolve(staticDir);
  const indexPath = join(root, 'index.html');

  return (request: FastifyRequest, reply: FastifyReply): boolean => {
    if (!existsSync(indexPath)) return false;
    const rawPath = request.url.split('?')[0] || '/';
    if (rawPath === '/api' || rawPath.startsWith('/api/')) return false;
    if (!['GET', 'HEAD'].includes(request.method)) return false;

    const resolved = safeResolve(root, rawPath === '/' ? 'index.html' : rawPath);
    if (!resolved) return false;

    try {
      const stat = statSync(resolved);
      if (stat.isFile()) {
        const isImmutableAsset = rawPath.startsWith('/assets/');
        sendFile(
          reply,
          resolved,
          isImmutableAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
        return true;
      }
    } catch {
      // File does not exist; fall through to asset 404 or SPA fallback.
    }

    if (extname(rawPath)) return false;
    sendFile(reply, indexPath, 'no-cache');
    return true;
  };
}
