import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';
import { findChrome, serveDir } from './index.js';

afterEach(() => vi.unstubAllEnvs());

it('CHROME 환경변수의 실행 파일을 우선한다', () => {
  vi.stubEnv('CHROME', '/custom/chrome');
  expect(findChrome()).toBe('/custom/chrome');
});

it('정적 파일과 폴더를 제공하고 범위 밖 경로를 거절한다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cdp-harness-serve-'));
  try {
    await mkdir(join(dir, 'guide'));
    await writeFile(join(dir, 'guide/index.html'), 'guide');
    await writeFile(join(dir, 'module.mjs'), 'export {}');
    const server = await serveDir(dir, {
      handler(_req, res, url) {
        if (url.pathname !== '/api/ping') return false;
        res.writeHead(201).end('pong');
        return true;
      },
    });
    try {
      const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
      const page = await fetch(base + '/guide');
      expect(page.status).toBe(200);
      expect(page.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(page.headers.get('cache-control')).toBe('no-store');
      expect(await page.text()).toBe('guide');
      const script = await fetch(base + '/module.mjs');
      expect(script.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
      expect(await script.text()).toBe('export {}');
      expect((await fetch(base + '/missing')).status).toBe(404);
      expect((await fetch(base + '/%2e%2e%2fouter')).status).toBe(403);
      const custom = await fetch(base + '/api/ping');
      expect(custom.status).toBe(201);
      expect(await custom.text()).toBe('pong');
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
