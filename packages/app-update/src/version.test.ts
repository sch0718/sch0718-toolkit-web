import { describe, expect, it, vi } from 'vitest';
import { watchVersion, type WatchVersionOptions } from './version.js';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

function pendingApproval() {
  let resolve!: (value: boolean) => void;
  const promise = new Promise<boolean>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}

function setup(
  o: {
    served?: unknown[];
    canAutoReload?: () => boolean;
    fail?: boolean;
    store?: ReturnType<typeof memory>;
    url?: string;
    beforeNotify?: NonNullable<WatchVersionOptions['beforeNotify']>;
  } = {},
) {
  let t = 1000;
  const served = [...(o.served ?? [{ version: 'b' }])];
  const fetch = vi.fn(async (url: URL, init: RequestInit) => {
    void url;
    void init;
    if (o.fail) throw new Error('offline');
    return { json: async () => served.shift() ?? served.at(-1) };
  });
  const doc = Object.assign(new EventTarget(), {
    visibilityState: 'visible' as DocumentVisibilityState,
    baseURI: 'https://app.test/places/123',
  });
  const reload = vi.fn();
  const onUpdate = vi.fn();
  const stop = watchVersion({
    current: 'a',
    onUpdate,
    reload,
    now: () => t,
    fetch,
    storage: () => o.store ?? memory(),
    ...(o.url ? { url: o.url } : {}),
    ...(o.beforeNotify ? { beforeNotify: o.beforeNotify } : {}),
    document: doc as unknown as NonNullable<WatchVersionOptions['document']>,
    ...(o.canAutoReload ? { canAutoReload: o.canAutoReload } : {}),
  });
  const settle = () => vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  const visible = async () => {
    doc.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r));
  };
  return {
    fetch,
    doc,
    reload,
    onUpdate,
    stop,
    settle,
    visible,
    advance: (ms: number) => (t += ms),
  };
}

describe('watchVersion', () => {
  it('시작할 때 깊은 경로에서도 출처 루트의 version.json을 캐시 없이 받는다', async () => {
    const s = setup({ served: [{ version: 'a' }] });
    await s.settle();
    const [url, init] = s.fetch.mock.calls[0]!;
    expect(String(url)).toBe('https://app.test/version.json');
    expect(init).toEqual({ cache: 'no-store' });
    expect(s.reload).not.toHaveBeenCalled();
    expect(s.onUpdate).not.toHaveBeenCalled();
  });

  it('접속 직후 다른 id면 바로 새로고침한다', async () => {
    const s = setup();
    await vi.waitFor(() => expect(s.reload).toHaveBeenCalledOnce());
  });

  it('하위 경로 배포는 url로 준다', async () => {
    const s = setup({ served: [{ version: 'a' }], url: '/app/version.json' });
    await s.settle();
    expect(String(s.fetch.mock.calls[0]![0])).toBe('https://app.test/app/version.json');
  });

  it('같은 새 id로 이미 자동 새로고침했으면(옛 HTML이 캐시에서 옴) 안내만 한다', async () => {
    const store = memory();
    const first = setup({ store });
    await vi.waitFor(() => expect(first.reload).toHaveBeenCalledOnce());
    const second = setup({ store });
    await vi.waitFor(() => expect(second.onUpdate).toHaveBeenCalledOnce());
    expect(second.reload).not.toHaveBeenCalled();
  });

  it('canAutoReload가 false면 안내만 한다', async () => {
    const s = setup({ canAutoReload: () => false });
    await vi.waitFor(() => expect(s.onUpdate).toHaveBeenCalledOnce());
    expect(s.reload).not.toHaveBeenCalled();
  });

  it('화면이 다시 보이면 간격이 지났을 때만 다시 확인하고, 쓰는 중이면 안내만 한다', async () => {
    const s = setup({ served: [{ version: 'a' }, { version: 'b' }] });
    await s.settle();
    s.doc.dispatchEvent(new Event('pointerdown'));
    await s.visible();
    expect(s.fetch).toHaveBeenCalledTimes(1);
    s.advance(30 * 60_000);
    await s.visible();
    await vi.waitFor(() => expect(s.onUpdate).toHaveBeenCalledOnce());
    expect(s.reload).not.toHaveBeenCalled();
    s.advance(30 * 60_000);
    await s.visible();
    expect(s.fetch).toHaveBeenCalledTimes(3);
    expect(s.onUpdate).toHaveBeenCalledOnce();
  });

  it('오류나 형식이 다른 응답은 조용히 넘긴다', async () => {
    const failing = setup({ fail: true });
    await failing.settle();
    const odd = setup({ served: [{ v: 'x' }] });
    await odd.settle();
    await new Promise((r) => setTimeout(r));
    for (const s of [failing, odd]) {
      expect(s.reload).not.toHaveBeenCalled();
      expect(s.onUpdate).not.toHaveBeenCalled();
    }
  });

  it('멈춘 뒤에는 알리지 않는다', async () => {
    const s = setup();
    s.stop();
    await s.settle();
    await new Promise((r) => setTimeout(r));
    expect(s.reload).not.toHaveBeenCalled();
    expect(s.onUpdate).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    '갈고리가 실패하면 다음 확인 때 같은 id를 다시 본다 (예외: %s)',
    async (throws) => {
      const beforeNotify = vi
        .fn<(version: string) => Promise<boolean>>(async () => true)
        .mockImplementationOnce(async () => {
          if (throws) throw new Error('오프라인 판 받기 실패');
          return false;
        });
      const s = setup({ served: [{ version: 'b' }, { version: 'b' }], beforeNotify });
      await vi.waitFor(() => expect(beforeNotify).toHaveBeenCalledExactlyOnceWith('b'));
      expect(s.reload).not.toHaveBeenCalled();
      expect(s.onUpdate).not.toHaveBeenCalled();
      s.advance(30 * 60_000);
      await s.visible();
      expect(beforeNotify.mock.calls).toEqual([['b'], ['b']]);
      expect(s.onUpdate).toHaveBeenCalledOnce();
    },
  );

  it('갈고리를 기다리다 감시를 멈추면 알리지 않는다', async () => {
    const ready = pendingApproval();
    const beforeNotify = vi.fn(() => ready.promise);
    const s = setup({ beforeNotify });
    await vi.waitFor(() => expect(beforeNotify).toHaveBeenCalledOnce());
    s.stop();
    ready.resolve(true);
    await s.visible();
    expect(s.reload).not.toHaveBeenCalled();
    expect(s.onUpdate).not.toHaveBeenCalled();
  });

  it('갈고리를 기다리는 중에는 두 번째 확인을 건너뛴다', async () => {
    const ready = pendingApproval();
    const beforeNotify = vi.fn(() => ready.promise);
    const s = setup({ served: [{ version: 'b' }, { version: 'b' }], beforeNotify });
    await vi.waitFor(() => expect(beforeNotify).toHaveBeenCalledOnce());
    s.advance(30 * 60_000);
    await s.visible();
    expect(s.fetch).toHaveBeenCalledOnce();
    ready.resolve(true);
    await vi.waitFor(() => expect(s.onUpdate).toHaveBeenCalledOnce());
    await s.visible();
    expect(s.fetch).toHaveBeenCalledTimes(2);
    expect(beforeNotify).toHaveBeenCalledOnce();
    expect(s.onUpdate).toHaveBeenCalledOnce();
  });
});
