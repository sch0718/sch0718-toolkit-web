import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createOfflinePack } from './index.js';

const base = 'https://example.com/game/';
const hash = (body: string) => createHash('sha1').update(body).digest('hex').slice(0, 12);
const row = (path: string, body: string) => [path, hash(body), body.length];
const saved = new Map<string, Map<string, Response>>();
const bodies = new Map<string, string>();
let list: unknown;
const locks = vi.fn(async (_name: string, action: () => unknown) => action());
const register = vi.fn<() => Promise<object>>();
const getRegistrations = vi.fn<() => Promise<object[]>>();
const fetchFile = vi.fn(async (key: string) => {
  if (key === base + 'offline.json') return Response.json(list);
  const body = bodies.get(key);
  return body === undefined
    ? new Response(null, { status: 404 })
    : new Response(body, {
        headers: {
          'content-encoding': 'gzip',
          'content-length': '20',
          'transfer-encoding': 'chunked',
        },
      });
});

function installList(version: string, body: string, shared = false) {
  list = {
    version,
    files: [row('index.html', body), ...(shared ? [row('shared.js', 'shared')] : [])],
  };
  bodies.set(base + 'index.html', body);
  if (shared) bodies.set(base + 'shared.js', 'shared');
}

const pack = (onProgress?: Parameters<typeof createOfflinePack>[0]['onProgress']) =>
  createOfflinePack({
    prefix: 'game-',
    hashHeader: 'x-hash',
    ...(onProgress ? { onProgress } : {}),
  });

beforeEach(() => {
  vi.clearAllMocks();
  saved.clear();
  bodies.clear();
  installList('v1', 'first');
  register.mockResolvedValue({ active: {} });
  getRegistrations.mockResolvedValue([]);
  vi.stubGlobal('document', { baseURI: base });
  vi.stubGlobal('navigator', {
    locks: { request: locks },
    serviceWorker: { register, getRegistrations },
  });
  vi.stubGlobal('fetch', fetchFile);
  vi.stubGlobal('caches', {
    keys: async () => [...saved.keys()],
    has: async (key: string) => saved.has(key),
    delete: async (key: string) => saved.delete(key),
    match: async (key: string, { cacheName }: { cacheName: string }) =>
      saved.get(cacheName)?.get(key)?.clone(),
    open: async (name: string) => {
      if (!saved.has(name)) saved.set(name, new Map());
      const cache = saved.get(name)!;
      return {
        match: async (key: string) => cache.get(key)?.clone(),
        put: async (key: string, response: Response) => cache.set(key, response),
      };
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('같은 받기는 한 번 실행하고 워커 등록 뒤 받은 판을 기록한다', async () => {
  saved.set('game-aborted', new Map());
  const progress = vi.fn();
  const offline = pack(progress);
  expect(await offline.partial()).toBe(true);
  expect(await offline.size()).toBe(5);
  const pending = offline.download();
  expect(offline.download()).toBe(pending);
  expect(await pending).toBe(true);
  expect(await offline.state()).toEqual({
    version: 'v1',
    cache: 'game-v1',
    at: expect.any(Number),
    files: 1,
    bytes: 5,
  });
  expect(await offline.partial()).toBe(false);
  expect(progress.mock.calls).toEqual([
    [{ done: 0, total: 1, bytes: 0, size: 5, failed: 0 }],
    [{ done: 1, total: 1, bytes: 5, size: 5, failed: 0 }],
  ]);
  expect(locks.mock.calls[0]?.[0]).toBe('game');
  expect(register).toHaveBeenCalledWith('sw.js', { type: 'module' });
  expect([...saved.keys()].sort()).toEqual(['game-meta', 'game-v1']);
  const headers = saved.get('game-v1')?.get(base + 'index.html')?.headers;
  expect(headers?.get('x-hash')).toBe(hash('first'));
  for (const name of ['content-encoding', 'content-length', 'transfer-encoding']) {
    expect(headers?.has(name)).toBe(false);
  }
});

it('갱신할 때 그대로인 파일을 복사하고 같은 판에는 아무것도 쓰지 않는다', async () => {
  const offline = pack();
  expect(await offline.update()).toBe('none');
  expect(fetchFile).not.toHaveBeenCalled();
  installList('v1', 'first', true);
  expect(await offline.download()).toBe(true);
  const meta = saved.get('game-meta')?.get(base + 'state');

  fetchFile.mockClear();
  installList('v1', 'unexpected', true);
  expect(await offline.update()).toBe('current');
  expect(await offline.download()).toBe(true);
  expect(fetchFile.mock.calls.map(([url]) => url)).toEqual([
    base + 'offline.json',
    base + 'offline.json',
  ]);
  expect(saved.get('game-meta')?.get(base + 'state')).toBe(meta);
  expect(
    await saved
      .get('game-v1')
      ?.get(base + 'index.html')
      ?.clone()
      .text(),
  ).toBe('first');

  fetchFile.mockClear();
  installList('v2', 'second', true);
  expect(await offline.update()).toBe('updated');
  expect(fetchFile.mock.calls.map(([url]) => url)).toEqual([
    base + 'offline.json',
    base + 'index.html',
  ]);
  expect(saved.has('game-v1')).toBe(false);
  expect(
    await saved
      .get('game-v2')
      ?.get(base + 'shared.js')
      ?.clone()
      .text(),
  ).toBe('shared');
});

it('목록이 비었거나 잘못됐거나 해시가 다르면 지금 판을 보존한다', async () => {
  const offline = pack();
  expect(await offline.download()).toBe(true);
  const meta = saved.get('game-meta')?.get(base + 'state');
  installList('v2', 'second');
  bodies.set(base + 'index.html', 'portal');
  expect(await offline.update()).toBe('failed');
  expect(await offline.download()).toBe(false);

  for (const files of [
    [],
    [row('../a', 'a')],
    [row('a//b', 'a')],
    [['a', 'bad', 1]],
    [['a', hash('a'), 0.5]],
  ]) {
    list = { version: 'v3', files };
    expect(await offline.download()).toBe(false);
  }
  expect(saved.get('game-meta')?.get(base + 'state')).toBe(meta);
  expect(
    await saved
      .get('game-v1')
      ?.get(base + 'index.html')
      ?.clone()
      .text(),
  ).toBe('first');
});

it('받기를 지우고 같은 범위의 지정한 워커만 해제한다', async () => {
  const offline = pack();
  expect(await offline.download()).toBe(true);
  saved.set('other', new Map());
  const makeRegistration = (scope: string, script: string) => ({
    scope,
    active: { scriptURL: scope + script },
    unregister: vi.fn(async () => true),
  });
  const ours = makeRegistration(base, 'sw.js');
  const otherScript = makeRegistration(base, 'other.js');
  const otherScope = makeRegistration('https://example.com/other/', 'sw.js');
  getRegistrations.mockResolvedValue([ours, otherScript, otherScope]);
  await offline.remove();
  expect([...saved.keys()]).toEqual(['other']);
  expect(ours.unregister).toHaveBeenCalledOnce();
  expect(otherScript.unregister).not.toHaveBeenCalled();
  expect(otherScope.unregister).not.toHaveBeenCalled();
  expect(await offline.state()).toBeNull();
});

it.each([true, false])('새 워커가 켜지거나 10초가 지날 때까지 기다린다 (%s)', async (activate) => {
  vi.useFakeTimers();
  const worker = Object.assign(new EventTarget(), { state: 'installing' });
  register.mockResolvedValue({ installing: worker, active: {} });
  const offline = pack();
  const pending = offline.download();
  await vi.advanceTimersByTimeAsync(0);
  // 실제 Web Crypto 작업이 끝나 등록에 닿을 때까지 이벤트 루프를 양보합니다.
  await vi.waitFor(() => expect(register).toHaveBeenCalledOnce());
  expect(await offline.state()).toBeNull();
  if (activate) {
    worker.state = 'activated';
    worker.dispatchEvent(new Event('statechange'));
  } else {
    await vi.advanceTimersByTimeAsync(10_000);
  }
  expect(await pending).toBe(activate);
  expect(Boolean(await offline.state())).toBe(activate);
});
