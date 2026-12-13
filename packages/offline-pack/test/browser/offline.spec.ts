import { expect, test } from '@playwright/test';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serveDir } from '../../../cdp-harness/src/index.js';
import { writeOfflineList } from '../../src/build.js';
import type { createOfflinePack } from '../../src/index.js';

declare global {
  interface Window {
    offline: ReturnType<typeof createOfflinePack>;
  }
}

test('서버가 꺼져도 열리고 새 판에서는 바뀐 파일만 다시 받는다', async ({ page }) => {
  const dir = await mkdtemp(join(tmpdir(), 'offline-pack-browser-'));
  const requests: string[] = [];
  const start = (port = 0) =>
    serveDir(dir, {
      port,
      handler(_req, _res, url) {
        requests.push(url.pathname);
        return false;
      },
    });
  let server: Awaited<ReturnType<typeof start>> | undefined;
  const stop = async () => {
    if (!server?.listening) return;
    const active = server;
    await new Promise<void>((resolve, reject) => {
      active.close((error) => (error ? reject(error) : resolve()));
      active.closeAllConnections();
    });
  };
  const writeList = () => writeOfflineList({ dir, skip: /^(offline\.json|sw\.js|lib\/sw\.js)$/ });

  try {
    await mkdir(join(dir, 'lib'));
    for (const file of ['index.js', 'list.js', 'sw.js']) {
      await copyFile(new URL('../../dist/' + file, import.meta.url), join(dir, 'lib', file));
    }
    await writeFile(
      join(dir, 'index.html'),
      `<!doctype html>
<meta charset="utf-8">
<h1>오프라인 시험</h1>
<script type="module">
  import { createOfflinePack } from './lib/index.js';
  window.offline = createOfflinePack({ prefix: 'test-offline-', hashHeader: 'x-test-hash' });
</script>`,
    );
    await writeFile(
      join(dir, 'sw.js'),
      `
import { serveOffline } from './lib/sw.js';
serveOffline({ prefix: 'test-offline-', pass: /^(offline\\.json|sw\\.js)$/ });
`,
    );
    const message = join(dir, 'message.txt');
    await writeFile(message, '첫 판');
    await writeList();

    server = await start();
    const port = (server.address() as AddressInfo).port;
    await page.goto('http://127.0.0.1:' + port);
    expect(await page.evaluate(() => window.offline.download())).toBe(true);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await stop();
    await page.reload();
    await expect(page.getByRole('heading', { name: '오프라인 시험' })).toBeVisible();
    expect(await page.evaluate(() => fetch('message.txt').then((res) => res.text()))).toBe('첫 판');

    await writeFile(message, '새 판');
    await writeList();
    server = await start(port);
    requests.length = 0;
    expect(await page.evaluate(() => window.offline.update())).toBe('updated');
    const listed = new Set(['/index.html', '/lib/index.js', '/lib/list.js', '/message.txt']);
    expect(requests.filter((path) => listed.has(path))).toEqual(['/message.txt']);
    expect(await page.evaluate(() => fetch('message.txt').then((res) => res.text()))).toBe('새 판');

    await page.evaluate(() => window.offline.remove());
    expect(
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
    ).toBe(0);
  } finally {
    await stop();
    await rm(dir, { recursive: true, force: true });
  }
});
