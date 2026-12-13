import { afterEach, expect, it, vi } from 'vitest';
import { serveOffline } from './sw.js';

afterEach(() => vi.unstubAllGlobals());

it('범위 안의 요청만 캐시에서 찾고 없으면 네트워크로 보낸다', async () => {
  const handlers = new Map<string, (event: never) => void>();
  const scope = {
    registration: { scope: 'https://example.com/game/' },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
    addEventListener: (name: string, listener: (event: never) => void) =>
      handlers.set(name, listener),
  };
  serveOffline({ prefix: 'game-', pass: /^api\// }, scope);
  const dispatch = (name: string, event: object) => handlers.get(name)?.(event as never);
  const waitUntil = vi.fn();
  dispatch('install', { waitUntil });
  dispatch('activate', { waitUntil });
  expect(scope.skipWaiting).toHaveBeenCalledOnce();
  expect(scope.clients.claim).toHaveBeenCalledOnce();
  expect(waitUntil).toHaveBeenCalledTimes(2);

  const fetch = vi.fn(async () => new Response('network'));
  const cache = new Map<string, string>();
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('caches', {
    match: async (key: string, { cacheName }: { cacheName: string }) => {
      const body = cache.get(cacheName + ':' + new URL(key).pathname);
      return body === undefined ? undefined : new Response(body);
    },
  });
  const request = (path: string, init?: RequestInit) => {
    const respondWith = vi.fn<(response: Promise<Response>) => void>();
    dispatch('fetch', {
      request: new Request(new URL(path, scope.registration.scope), init),
      respondWith,
    });
    return respondWith.mock.calls[0]?.[0].then((response) => response.text());
  };
  expect(request('api/check')).toBeUndefined();
  expect(request('file', { cache: 'no-store' })).toBeUndefined();
  expect(request('file', { method: 'POST' })).toBeUndefined();
  expect(request('https://other.example/game/')).toBeUndefined();
  expect(request('/other/file')).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  expect(await request('')).toBe('network');

  cache.set('game-meta:/game/state', '{"cache":"game-v1"}');
  cache.set('game-v1:/game/index.html', 'home');
  cache.set('game-v1:/game/dir/index.html', 'directory');
  cache.set('game-v1:/game/guide.html', 'guide');
  expect(await request('?from=menu')).toBe('home');
  expect(await request('dir/')).toBe('directory');
  expect(await request('guide')).toBe('guide');
  expect(await request('miss.js')).toBe('network');
  expect(fetch).toHaveBeenCalledTimes(2);
});
