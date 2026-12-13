import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
};

export async function serveDir(
  root: string,
  {
    port = 0,
    host = '127.0.0.1',
    handler,
  }: {
    port?: number;
    host?: string;
    handler?: (req: IncomingMessage, res: ServerResponse, url: URL) => boolean | Promise<boolean>;
  } = {},
): Promise<Server> {
  root = await realpath(root);
  function outside(file: string) {
    const path = relative(root, file);
    return path === '..' || path.startsWith('..' + sep) || isAbsolute(path);
  }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (await handler?.(req, res, url)) return;
    } catch {
      if (res.headersSent) res.destroy();
      else res.writeHead(500).end();
      return;
    }
    try {
      const path = resolve(root, '.' + decodeURIComponent(url.pathname));
      if (outside(path)) {
        res.writeHead(403).end();
        return;
      }
      let file = await realpath(path);
      if (!outside(file) && (await stat(file)).isDirectory()) {
        file = await realpath(resolve(file, 'index.html'));
      }
      if (outside(file)) {
        res.writeHead(403).end();
        return;
      }
      const body = await readFile(file);
      res
        .writeHead(200, {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
          'cache-control': 'no-store',
        })
        .end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
