// 공용 패키지를 소비하는 앱처럼 import해 타입 검사만 한다. 패키지를 추가하면 여기에도 추가한다.
import { createSeenStore, type SeenStore } from '@sch0718/seen-store';

const IDS = ['library', 'map'] as const;
const store: SeenStore<(typeof IDS)[number]> = createSeenStore({ key: 'compat:v1', ids: IDS });
store.mark('map');
// @ts-expect-error 목록에 없는 식별자는 타입 오류여야 한다
store.mark('unknown');
export const seen: boolean = store.read().has('library');

import {
  KAKAO_LINK_MAX,
  kakaoLinkFits,
  kakaoReady,
  preloadKakao,
  sendKakao,
  shareOrCopy,
  type KakaoCard,
  type KakaoShareConfig,
} from '@sch0718/kakao-share';

const kakao: KakaoShareConfig = { appKey: 'compat-key', maxLinkLength: KAKAO_LINK_MAX };
const card: KakaoCard = { title: '제목', url: 'https://app.test/s/abc', buttonTitle: '보기' };
// @ts-expect-error 카드에는 url이 꼭 있어야 한다
const noUrl: KakaoCard = { title: '제목' };
export const kakaoChecks: [boolean, boolean, boolean, unknown] = [
  kakaoLinkFits(card.url, kakao),
  kakaoReady(),
  sendKakao(card, kakao),
  noUrl,
];
export const kakaoLoad: Promise<void> = preloadKakao(kakao);
export const shared: Promise<'shared' | 'copied' | 'cancelled' | 'failed'> = shareOrCopy(
  card.url,
  card.title,
  { copy: async () => undefined },
);

import { effects, motionCss, svgDocument, textWidth, type Effect } from '@sch0718/motion-kit';

const custom: Effect = { name: 'spin', rule: () => '', keyframes: () => '' };
const css: string = motionCss({
  sceneLength: 3,
  scenes: 2,
  font: 'sans-serif',
  effects: [effects.rise, effects.draw({ seconds: 1 }), custom],
});
// @ts-expect-error 글꼴은 서비스가 꼭 준다
motionCss({ sceneLength: 3, scenes: 2, effects: [] });
export const svg: string = svgDocument({ w: 10, h: 10, title: 't', desc: 'd', css, body: '' });
export const width: number = textWidth('가나', 12);

// Node 타입 없이 개발·시험 진입점의 선언을 검사한다.
import {
  createFakeSocial,
  createTestTokens,
  FAKE_CLIENT_IDS,
  fakeAuthorizeUrl,
} from '@sch0718/firebase-session/testing';
export const fakeSocial = createFakeSocial({ basePath: '/dev/fake-social' });
export const fakeClientId: string = FAKE_CLIENT_IDS.kakao;
export const testTokens = createTestTokens({ projectId: 'compat-test' });
export const fakeUrl: string = fakeAuthorizeUrl(
  'https://kauth.kakao.com/oauth/authorize?state=s',
  'http://localhost/dev/fake-social',
);

// 토큰 시험 도구(Node 시험 전용)의 선언을 검사한다.
import {
  blockProblems,
  composite,
  contrast,
  mergeTokenBlocks,
  readTokenBlocks,
  tokenValue,
  type TokenBlocks,
} from '@sch0718/token-check';
const tokenBlocks: TokenBlocks = mergeTokenBlocks(
  readTokenBlocks(':root{--bg:#fff}'),
  readTokenBlocks(':root{--t1:#000}'),
);
export const tokenProblems: string[] = blockProblems(tokenBlocks, /^sp-/);
export const ratio: number = contrast(
  tokenValue(tokenBlocks.light, 't1'),
  composite('rgba(0,0,0,.1)', '#fff'),
);

import { watchVersion, type WatchVersionOptions } from '@sch0718/app-update';
import { appVersion } from '@sch0718/vite-app/app-version';

const offline = createOfflinePack({ prefix: 'compat-offline-', hashHeader: 'x-compat-hash' });
const versionOptions: WatchVersionOptions = {
  current: 'abc',
  beforeNotify: async () => (await offline.update()) !== 'failed',
  onUpdate: (reload) => reload(),
  canAutoReload: () => true,
};
export const stopVersion: () => void = watchVersion(versionOptions);
export const versionPlugin: { name: string } = appVersion({ version: 'abc' });

// 번들러 없는 정적 사이트와 Worker 진입점의 선언을 검사합니다.
import { createOfflinePack, type OfflineState } from '@sch0718/offline-pack';
import { serveOffline } from '@sch0718/offline-pack/sw';
import { render, type Sound } from '@sch0718/sfx-synth';
import { PRESETS } from '@sch0718/sfx-synth/presets';
import {
  defaultDeps,
  errorResponse,
  isAdmin,
  normalizeAccount,
  parseAdminAccounts,
  sessionAuthFromEnv,
  type D1Database,
  type SessionAuth,
} from '@sch0718/firebase-session/worker';

declare const db: D1Database;

export const offlineState: Promise<OfflineState | null> = offline.state();
export const worker = () => serveOffline({ prefix: 'compat-offline-', pass: /^api\// });
const sound: Sound = PRESETS[0]?.sound ?? { layers: [] };
export const samples: Float32Array = render(sound, { seed: 1 });

const deps = defaultDeps();
export const adminAccounts: Set<string> = parseAdminAccounts('naver:AbC');
export const admin: boolean = isAdmin('naver:AbC', normalizeAccount(' NAVER: AbC '));
export const sessionError: Response = errorResponse(new Error(), deps.log);
export const sessionFromEnv: SessionAuth = sessionAuthFromEnv({ DB: db }, deps, {
  sessionHeader: 'X-Compat-Session',
  redirectUris: ['https://app.test/callback'],
});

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
