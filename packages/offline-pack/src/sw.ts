type LifetimeEvent = { waitUntil(promise: Promise<unknown>): void };
type FetchEvent = { request: Request; respondWith(promise: Promise<Response>): void };

interface ServiceWorkerScopeLike {
  registration: { scope: string };
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: 'install' | 'activate', listener: (event: LifetimeEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
}

export function serveOffline(
  { prefix, pass }: { prefix: string; pass: RegExp },
  scope: ServiceWorkerScopeLike = globalThis as unknown as ServiceWorkerScopeLike,
): void {
  const base = new URL(scope.registration.scope);
  const metaKey = new URL('state', base).href;
  scope.addEventListener('install', (event) => event.waitUntil(scope.skipWaiting()));
  scope.addEventListener('activate', (event) => event.waitUntil(scope.clients.claim()));

  async function cached(path: string) {
    try {
      const meta = await caches.match(metaKey, { cacheName: prefix + 'meta' });
      const saved = await meta?.json();
      if (!saved?.cache) return;
      const match = (key: string) =>
        caches.match(new URL(key, base).href, { cacheName: saved.cache });
      if (!path || path.endsWith('/')) return await match(path + 'index.html');
      const hit = await match(path);
      if (hit || path.split('/').at(-1)?.includes('.')) return hit;
      return await match(path + '.html');
    } catch {
      return;
    }
  }

  scope.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET' || request.cache === 'no-store') return;
    const url = new URL(request.url);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
    const path = url.pathname.slice(base.pathname.length);
    pass.lastIndex = 0;
    if (pass.test(path)) return;
    event.respondWith(cached(path).then((hit) => hit ?? fetch(request)));
  });
}
