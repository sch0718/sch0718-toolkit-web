// D1 선언의 보존된 node 참조만으로 Node 타입을 불러오는지 검사한다.
import { createTestD1, type TestD1 } from '@sch0718/firebase-session/testing/d1';
import type { D1Database } from '@sch0718/firebase-session/worker';

const db: TestD1 = createTestD1({
  migrations: new URL('file:///tmp/migrations/'),
  through: '0001.sql',
});
export const database: D1Database = db;
export const raw = db.raw;
export const row = raw.prepare('SELECT 1 AS n').get();
db.interleave = true;
db.failNextBatchAt(0);
db.close();

// Node에서 쓰는 새 진입점의 선언을 검사합니다.
import { findChrome, launch, serveDir, waitFor } from '@sch0718/cdp-harness';
import { helpDocs } from '@sch0718/motion-kit';
import { writeOfflineList } from '@sch0718/offline-pack/build';
import { resolveAppVersion } from '@sch0718/vite-app/version';

export const buildVersion: string = resolveAppVersion(undefined, {}, () => 'abc', { dirty: true });
export const offlineList = () => writeOfflineList({ dir: 'site', skip: /^offline\.json$/ });
export const chrome: string | null = findChrome();
export const serve = () => serveDir('site');
export async function launchCheck() {
  const browser = await launch();
  const tab = await browser.newTab();
  await waitFor(() => tab.evaluate((x: number) => x === 1, 1));
  await tab.close();
  await browser.close();
}
export const help: string = helpDocs({ appName: '예제', cmd: 'pnpm build:motion' }).index([]);
