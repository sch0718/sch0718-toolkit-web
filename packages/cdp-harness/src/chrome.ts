import { execFileSync, spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, readlinkSync, rmSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export function findChrome(): string | null {
  const override = process.env['CHROME'];
  if (override) return override;
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (existsSync(mac)) return mac;
  for (const name of ['google-chrome', 'chromium', 'chromium-browser']) {
    if (spawnSync('which', [name]).status === 0) return name;
  }
  return null;
}

const PREFIX = 'cdp-harness-';
const live = new Map<string, ChildProcess>();
const rmOptions = { recursive: true, force: true, maxRetries: 3, retryDelay: 100 };

function removeProfile(dir: string) {
  try {
    rmSync(dir, rmOptions);
  } catch {
    // 다음 실행에서 남은 프로필을 다시 살핍니다.
  }
}

function drop(dir: string) {
  const child = live.get(dir);
  live.delete(dir);
  if (child?.pid && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  removeProfile(dir);
}

let hooked = false;
function hookExit() {
  if (hooked) return;
  hooked = true;
  const cleanup = () => {
    for (const dir of live.keys()) drop(dir);
  };
  process.on('exit', cleanup);
  // SIGHUP은 nohup으로 실행한 스크립트가 계속 돌도록 그대로 둡니다.
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ] as const) {
    process.prependListener(signal, () => {
      cleanup();
      if (process.listenerCount(signal) <= 1) process.exit(code);
    });
  }
}

function ps(pid: number, column: string) {
  try {
    return execFileSync('ps', ['-ww', '-o', column + '=', '-p', String(pid)], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function sweepStale() {
  for (const entry of readdirSync(tmpdir(), { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith(PREFIX)) continue;
    const dir = join(tmpdir(), entry.name);
    if (live.has(dir)) continue;
    let keep = false;
    try {
      const pid = Number(readlinkSync(join(dir, 'SingletonLock')).split('-').pop());
      if (pid > 0) {
        try {
          process.kill(pid, 0);
          keep = true;
        } catch (error) {
          keep = (error as NodeJS.ErrnoException).code === 'EPERM';
        }
        // PID가 재사용됐을 수 있으므로 프로필 경로와 부모 프로세스를 함께 확인합니다.
        if (
          keep &&
          ps(pid, 'ppid') === '1' &&
          ps(pid, 'command').includes('--user-data-dir=' + dir)
        ) {
          process.kill(pid, 'SIGKILL');
          keep = false;
        }
      }
    } catch {
      // 잠금이 없으면 Chrome이 아직 프로필을 만드는 중일 수 있습니다.
      try {
        keep = Date.now() - statSync(dir).mtimeMs < 10 * 60_000;
      } catch {
        continue;
      }
    }
    if (!keep) removeProfile(dir);
  }
}

export async function waitFor(
  check: () => unknown,
  {
    timeout = 20_000,
    interval = 100,
    label = '확인',
  }: {
    timeout?: number;
    interval?: number;
    label?: string;
  } = {},
): Promise<void> {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await check()) return;
    await sleep(Math.min(interval, Math.max(0, end - Date.now())));
  }
  throw new Error(label + ' 기한이 지났습니다.');
}

type Send = <T = unknown>(method: string, params?: object) => Promise<T>;
type On = <T = unknown>(event: string, fn: (params: T) => void) => () => void;

async function connect(
  address: string,
  timeout: number,
  sockets: Set<WebSocket>,
  requestTimeout = timeout,
) {
  const socket = new WebSocket(address);
  sockets.add(socket);
  socket.addEventListener('close', () => sockets.delete(socket), { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(new Error('CDP에 연결하지 못했습니다.'));
      socket.addEventListener(
        'open',
        () => {
          socket.removeEventListener('error', fail);
          resolve();
        },
        { once: true },
      );
      socket.addEventListener('error', fail, { once: true });
      timer = setTimeout(fail, timeout);
    });
  } catch (error) {
    socket.close();
    throw error;
  } finally {
    clearTimeout(timer);
  }

  let id = 0;
  const waiting = new Map<number, (error: Error | null, result?: unknown) => void>();
  const listeners = new Map<string, Set<(params: unknown) => void>>();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data) as {
      id?: number;
      error?: { message: string };
      result?: unknown;
      method?: string;
      params?: unknown;
    };
    if (message.id !== undefined) {
      waiting.get(message.id)?.(
        message.error ? new Error(message.error.message) : null,
        message.result,
      );
    } else if (message.method) {
      for (const fn of listeners.get(message.method) ?? []) fn(message.params);
    }
  });
  socket.addEventListener('close', () => {
    for (const finish of waiting.values()) finish(new Error('DevTools 연결이 닫혔습니다.'));
    listeners.clear();
  });
  const send: Send = <T>(method: string, params = {}) =>
    new Promise<T>((resolve, reject) => {
      const requestId = ++id;
      const finish = (error: Error | null, result?: unknown) => {
        clearTimeout(timer);
        waiting.delete(requestId);
        if (error) reject(error);
        else resolve(result as T);
      };
      const timer = setTimeout(
        () => finish(new Error(method + ' 기한이 지났습니다.')),
        requestTimeout,
      );
      waiting.set(requestId, finish);
      try {
        if (socket.readyState !== WebSocket.OPEN) throw new Error('DevTools 연결이 닫혔습니다.');
        socket.send(JSON.stringify({ id: requestId, method, params }));
      } catch (error) {
        finish(error as Error);
      }
    });
  const on: On = (event, fn) => {
    const listener = fn as (params: unknown) => void;
    const group = listeners.get(event) ?? new Set();
    listeners.set(event, group);
    group.add(listener);
    return () => {
      group.delete(listener);
    };
  };
  return { send, on, close: () => socket.close() };
}

export interface Tab {
  send: Send;
  on: On;
  evaluate<T = unknown>(expression: string): Promise<T>;
  evaluate<T, Args extends unknown[]>(fn: (...args: Args) => T, ...args: Args): Promise<Awaited<T>>;
  goto(url: string): Promise<void>;
  screenshot(file: string): Promise<void>;
  close(): Promise<void>;
}

export interface Browser {
  port: number;
  send: Send;
  newTab(url?: string, options?: { ready?: string }): Promise<Tab>;
  close(): Promise<void>;
}

export async function launch({
  args = [],
  timeout = 20_000,
  requestTimeout = timeout,
}: {
  args?: string[];
  /** Chrome 시작·연결·페이지 열기를 기다리는 시간 */
  timeout?: number;
  /** CDP 요청 하나(오래 기다리는 evaluate 등)를 기다리는 시간 */
  requestTimeout?: number;
} = {}): Promise<Browser> {
  const chrome = findChrome();
  if (!chrome)
    throw new Error('Chrome을 찾지 못했습니다. CHROME 환경변수에 실행 파일 경로를 넣으세요.');
  hookExit();
  sweepStale();
  const dir = mkdtempSync(join(tmpdir(), PREFIX));
  const sockets = new Set<WebSocket>();
  try {
    const child = spawn(
      chrome,
      [
        '--headless=new',
        '--remote-debugging-port=0',
        '--user-data-dir=' + dir,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--mute-audio',
        '--window-size=1280,860',
        ...args,
        'about:blank',
      ],
      { stdio: 'ignore' },
    );
    live.set(dir, child);
    let spawnError: Error | undefined;
    child.once('error', (error) => {
      spawnError = error;
    });
    let port = 0;
    await waitFor(
      async () => {
        if (spawnError) throw spawnError;
        if (child.exitCode !== null || child.signalCode !== null)
          throw new Error('Chrome이 시작 중 닫혔습니다.');
        const info = await readFile(join(dir, 'DevToolsActivePort'), 'utf8').catch(() => '');
        if (info.includes('\n')) port = Number(info.split('\n')[0]);
        return port;
      },
      { timeout, label: 'Chrome 시작' },
    );

    async function debugInfo<T>(path: string): Promise<T> {
      const response = await fetch('http://127.0.0.1:' + port + '/json/' + path, {
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) throw new Error('Chrome 디버깅 정보를 읽지 못했습니다.');
      return (await response.json()) as T;
    }

    const info = await debugInfo<{ webSocketDebuggerUrl: string }>('version');
    const browser = await connect(info.webSocketDebuggerUrl, timeout, sockets, requestTimeout);
    return {
      port,
      send: browser.send,
      async newTab(url, { ready = 'document.readyState === "complete"' } = {}) {
        const { targetId } = await browser.send<{ targetId: string }>('Target.createTarget', {
          url: 'about:blank',
        });
        let page: Awaited<ReturnType<typeof connect>> | undefined;
        const closeTarget = async () => {
          await browser.send('Target.closeTarget', { targetId });
        };
        try {
          const pages = await debugInfo<{ id: string; webSocketDebuggerUrl: string }[]>('list');
          const address = pages.find((item) => item.id === targetId)?.webSocketDebuggerUrl;
          if (!address) throw new Error('Chrome 검사 탭을 찾지 못했습니다.');
          const connection = (page = await connect(address, timeout, sockets, requestTimeout));
          await connection.send('Runtime.enable');
          await connection.send('Page.enable');

          const evaluate = async <T, Args extends unknown[] = unknown[]>(
            expression: string | ((...args: Args) => T),
            ...values: Args
          ): Promise<Awaited<T>> => {
            const result = await connection.send<{
              exceptionDetails?: { exception?: { description?: string }; text: string };
              result: { value: Awaited<T> };
            }>('Runtime.evaluate', {
              expression:
                typeof expression === 'string'
                  ? expression
                  : '(' + expression + ')(...' + JSON.stringify(values) + ')',
              awaitPromise: true,
              returnByValue: true,
            });
            if (result.exceptionDetails) {
              throw new Error(
                result.exceptionDetails.exception?.description ?? result.exceptionDetails.text,
              );
            }
            return result.result.value;
          };

          const tab: Tab = {
            send: connection.send,
            on: connection.on,
            evaluate,
            async goto(url) {
              let loader: string | undefined;
              const stop = connection.on<{ frame: { parentId?: string; loaderId: string } }>(
                'Page.frameNavigated',
                ({ frame }) => {
                  if (!frame.parentId) loader = frame.loaderId;
                },
              );
              try {
                const nav = await connection.send<{ errorText?: string; loaderId?: string }>(
                  'Page.navigate',
                  { url },
                );
                if (nav.errorText) throw new Error(nav.errorText);
                // 이동 뒤 페이지가 스스로 새로고침하면 마지막 주 프레임의 준비를 기다립니다.
                await waitFor(
                  () =>
                    (!nav.loaderId || loader !== undefined) &&
                    evaluate<boolean>(ready).catch(() => false),
                  { timeout, label: '페이지 열기 (' + url + ')' },
                );
              } finally {
                stop();
              }
            },
            async screenshot(file) {
              const result = await connection.send<{ data: string }>('Page.captureScreenshot', {
                format: 'png',
              });
              await writeFile(file, Buffer.from(result.data, 'base64'));
            },
            async close() {
              try {
                await closeTarget();
              } finally {
                connection.close();
              }
            },
          };
          if (url) await tab.goto(url);
          return tab;
        } catch (error) {
          page?.close();
          await closeTarget().catch(() => {});
          throw error;
        }
      },
      async close() {
        for (const socket of sockets) socket.close();
        if (!live.has(dir)) return;
        if (child.exitCode === null && child.signalCode === null) {
          const controller = new AbortController();
          try {
            const gone = once(child, 'exit', { signal: controller.signal });
            child.kill();
            await Promise.race([gone, sleep(3000, undefined, { signal: controller.signal })]);
          } finally {
            controller.abort();
            drop(dir);
          }
        } else {
          drop(dir);
        }
      },
    };
  } catch (error) {
    for (const socket of sockets) socket.close();
    drop(dir);
    throw error;
  }
}
