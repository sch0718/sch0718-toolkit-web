import { parseList } from './list.js';

export type OfflineState = {
  version: string;
  cache: string;
  at: number;
  files: number;
  bytes: number;
};
export type OfflineProgress = {
  done: number;
  total: number;
  bytes: number;
  size: number;
  failed: number;
};

type UpdateResult = 'none' | 'current' | 'updated' | 'failed';

export function createOfflinePack({
  prefix,
  hashHeader,
  sw = 'sw.js',
  onProgress,
}: {
  prefix: string;
  hashHeader: string;
  sw?: string;
  onProgress?: (progress: OfflineProgress) => void;
}) {
  const meta = prefix + 'meta';
  const lock = prefix.replace(/-$/, '');
  const url = (path: string) => new URL(path, document.baseURI).href;
  let pending: Promise<boolean> | undefined;
  let localQueue: Promise<unknown> = Promise.resolve();

  async function withLock<T>(action: () => Promise<T>): Promise<T> {
    if (navigator.locks) return navigator.locks.request(lock, action);
    // 잠금 API가 없는 환경에서도 같은 페이지의 받기와 지우기는 겹치지 않게 합니다.
    const next = localQueue.then(action);
    localQueue = next.catch(() => {});
    return next;
  }

  async function state(): Promise<OfflineState | null> {
    try {
      const response = await caches.match(url('state'), { cacheName: meta });
      const saved = await response?.json();
      return saved?.cache && (await caches.has(saved.cache)) ? saved : null;
    } catch {
      return null;
    }
  }

  async function partial(): Promise<boolean> {
    try {
      return (
        !(await state()) &&
        (await caches.keys()).some((key) => key.startsWith(prefix) && key !== meta)
      );
    } catch {
      return false;
    }
  }

  // AbortSignal.timeout은 iOS 16부터라 직접 끊습니다.
  async function fresh(key: string) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 120_000);
    try {
      return await fetch(key, { cache: 'no-store', signal: abort.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function readList() {
    const response = await fresh(url('offline.json'));
    if (!response.ok) throw new Error('오프라인 목록을 받지 못했습니다.');
    return parseList(await response.json());
  }

  const totalBytes = (files: Awaited<ReturnType<typeof readList>>['files']) =>
    files.reduce((total, [, , bytes]) => total + bytes, 0);

  async function size(): Promise<number> {
    return totalBytes((await readList()).files);
  }

  // 클래식으로 등록합니다. 받아 둔 기기의 옛 페이지도 같은 워커를 클래식으로 등록하기 때문입니다.
  const registerWorker = () => navigator.serviceWorker.register(sw);

  async function register(): Promise<void> {
    await registerWorker();
  }

  async function enableWorker() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopListening: (() => void) | undefined;
    try {
      await Promise.race([
        registerWorker().then((reg) => {
          if (timer === undefined) return;
          const worker = reg.installing ?? reg.waiting;
          if (!worker && reg.active) return;
          return new Promise<void>((resolve) => {
            const onChange = () => {
              if (worker?.state === 'activated') resolve();
            };
            worker?.addEventListener('statechange', onChange);
            stopListening = () => worker?.removeEventListener('statechange', onChange);
            onChange();
          });
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('오프라인 워커를 켜지 못했습니다.')), 10_000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      timer = undefined;
      stopListening?.();
    }
  }

  async function putFile(cache: Cache, old: Cache | undefined, path: string, hash: string) {
    const key = url(path);
    if ((await cache.match(key))?.headers.get(hashHeader) === hash) return;
    const previous = await old?.match(key);
    if (previous?.headers.get(hashHeader) === hash) {
      await cache.put(key, previous);
      return;
    }
    const response = await fresh(key);
    if (!response.ok) throw new Error('파일을 받지 못했습니다.');
    const body = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', body), 0, 6);
    const received = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (received !== hash) throw new Error('목록과 다른 파일을 받았습니다.');
    const headers = new Headers(response.headers);
    for (const name of ['content-encoding', 'content-length', 'transfer-encoding'])
      headers.delete(name);
    headers.set(hashHeader, hash);
    await cache.put(
      key,
      new Response(response.status === 204 || response.status === 205 ? null : body, {
        status: response.status,
        headers,
      }),
    );
  }

  async function receive(updateOnly: boolean): Promise<UpdateResult> {
    const current = await state();
    if (updateOnly && !current) return 'none';
    const { version, files } = await readList();
    if (current?.version === version) return 'current';
    void navigator.storage?.persist?.().catch(() => {});
    const name = prefix + version;
    const cache = await caches.open(name);
    const old = current && current.cache !== name ? await caches.open(current.cache) : undefined;
    const progress: OfflineProgress = {
      done: 0,
      total: files.length,
      bytes: 0,
      size: totalBytes(files),
      failed: 0,
    };
    const notify = () => onProgress?.({ ...progress });
    notify();
    try {
      let next = 0;
      await Promise.all(
        Array.from({ length: 6 }, async () => {
          for (let file = files[next++]; file; file = files[next++]) {
            const [path, hash, bytes] = file;
            try {
              await putFile(cache, old, path, hash.toLowerCase());
              progress.done++;
              progress.bytes += bytes;
            } catch {
              progress.failed++;
            }
            const processed = progress.done + progress.failed;
            if (processed < progress.total && processed % 20 === 0) notify();
          }
        }),
      );
      if (progress.failed) return 'failed';
      await enableWorker();
      if (!(await caches.has(name))) return 'failed';
      const saved: OfflineState = {
        version,
        cache: name,
        at: Date.now(),
        files: files.length,
        bytes: progress.size,
      };
      // 정적 Response.json은 iOS 17부터라 쓰지 않습니다.
      await (
        await caches.open(meta)
      ).put(
        url('state'),
        new Response(JSON.stringify(saved), { headers: { 'content-type': 'application/json' } }),
      );
      // 받은 판을 기록했으므로 옛 캐시를 못 지워도 새 판은 계속 쓸 수 있습니다.
      await caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key.startsWith(prefix) && key !== name && key !== meta)
              .map((key) => caches.delete(key)),
          ),
        )
        .catch(() => {});
      return 'updated';
    } finally {
      notify();
    }
  }

  function download(): Promise<boolean> {
    pending ??= Promise.resolve()
      .then(() => withLock(() => receive(false)))
      .then((result) => result === 'current' || result === 'updated')
      .catch(() => false)
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }

  async function update(): Promise<UpdateResult> {
    try {
      return await withLock(() => receive(true));
    } catch {
      return 'failed';
    }
  }

  async function remove(): Promise<void> {
    await pending;
    await withLock(async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix)) await caches.delete(key);
      }
      const scope = url('./');
      const script = new URL(url(sw)).pathname;
      for (const reg of await navigator.serviceWorker.getRegistrations()) {
        const worker = reg.installing ?? reg.waiting ?? reg.active;
        if (
          reg.scope.startsWith(scope) &&
          worker &&
          new URL(worker.scriptURL).pathname.endsWith(script)
        ) {
          await reg.unregister();
        }
      }
    });
  }

  return { state, partial, size, download, update, remove, register };
}
