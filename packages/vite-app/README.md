# @sch0718/vite-app

서비스마다 되풀이되는 Vite 설정을 모았습니다. PWA 옵션 팩토리(`createPwaOptions`)와 개발 서버 전용 CSP 완화 플러그인(`devCsp`)입니다. Vite 설정에서 쓸 때는 서비스가 필요한 peer 의존성(`vite`·`vite-plugin-pwa`)을 설치합니다.

## PWA 옵션

```ts
// vite.config.ts
import { AUTH_GLOB_IGNORES, AUTH_NAVIGATE_DENYLIST } from '@sch0718/firebase-session/vite';
import { createPwaOptions } from '@sch0718/vite-app';
import { VitePWA } from 'vite-plugin-pwa';

const pwaOptions = createPwaOptions({
  manifest: {
    name: '가즈아',
    short_name: '가즈아',
    description: '관심종목을 한 차트에 나란히 놓고 비교해요',
    theme_color: '#5b47e0',
    background_color: '#f6f7f9',
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  cachePrefix: 'gazua',
  globIgnores: ['help/**', ...AUTH_GLOB_IGNORES],
  navigateFallbackDenylist: AUTH_NAVIGATE_DENYLIST,
  runtimeCaching: [
    {
      urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('/universe.json'),
      handler: 'StaleWhileRevalidate',
      options: { cacheName: 'gazua-universe' },
    },
  ],
});

export default { plugins: [VitePWA(pwaOptions)] };
```

공통 기본값은 다음과 같습니다.

- `registerType: 'autoUpdate'`, `injectRegister: 'script'`. CSP가 `script-src 'self'`여도 되도록 인라인 스크립트 대신 같은 출처의 `registerSW.js`로 등록합니다.
- `skipWaiting`, `clientsClaim`을 켜서 새 버전이 바로 활성화됩니다.
- 매니페스트 기본값은 `lang: 'ko'`, `start_url: './'`, `scope: './'`, `display: 'standalone'`입니다. `manifest`에 같은 키를 주면 덮어씁니다.
- 앱 셸(`PWA_GLOB_PATTERNS`: html·js·css·svg·png·webmanifest)만 미리 담습니다. 뺄 파일은 `globIgnores`로 줍니다.
- 확장자가 있는 주소는 앱 셸 `index.html`로 대신 답하지 않습니다. 더 막을 주소는 `navigateFallbackDenylist`로 줍니다.
- 같은 출처의 `.woff2`는 `<cachePrefix>-fonts`에 `CacheFirst`로 담습니다. `runtimeCaching`으로 준 서비스 규칙은 그 뒤에 붙습니다. 외부 API 요청은 캐시하지 않습니다.

## 개발 서버 CSP

```ts
import { devCsp } from '@sch0718/vite-app';

export default { plugins: [devCsp()] };
```

`vite` 개발 서버(`serve`)에서만 `index.html`의 `connect-src`에 `http://localhost:*`, `http://127.0.0.1:*`를 더합니다. Node 프록시나 `wrangler dev`에 붙기 위해서입니다. `http://[::1]:*` 같은 IPv6 리터럴은 CSP 출처 문법에 없어 브라우저가 무시하고 경고만 내므로 넣지 않습니다. 빌드 결과의 CSP는 바뀌지 않습니다. 출처를 바꾸려면 `devCsp({ connectSources: ['http://localhost:8788'] })`로 줍니다.

`index.html`의 CSP에 `connect-src 'self' https:`가 그대로 들어 있어야 합니다. 없으면 조용히 넘어가지 않고 오류로 멈춥니다.

## 앱 버전 id (`appVersion`)

```ts
// vite.config.ts
import { appVersion } from '@sch0718/vite-app/app-version';

export default { plugins: [appVersion()] };
```

```ts
// src/vite-env.d.ts
interface ImportMetaEnv {
  readonly APP_VERSION: string;
}
```

- 빌드할 때 id를 정해 앱 코드의 `import.meta.env.APP_VERSION`에 넣고, 배포 루트에 `version.json`(`{"version":"<id>"}`)을 냅니다. `@sch0718/app-update`의 `watchVersion`이 이 둘을 비교해 새 배포를 알아챕니다.
- id는 `appVersion({ version })` → 빌드 환경의 커밋 SHA(`CF_PAGES_COMMIT_SHA`·`WORKERS_CI_COMMIT_SHA`·`GITHUB_SHA`) → `git rev-parse HEAD` → 빌드 시각 순서로 정합니다. 같은 커밋을 다시 빌드하면 id가 같아 「새 버전」으로 보지 않습니다.
- 개발 서버에서는 `'dev'`이고 `version.json`을 내지 않습니다. `watchVersion`은 `import.meta.env.PROD`일 때만 켭니다.
- 서브경로로 둔 이유: 루트 진입점의 선언 파일은 `vite-plugin-pwa` 타입을 참조합니다. PWA를 쓰지 않는 서비스도 타입 검사가 깨지지 않게 따로 뒀습니다(`vite-plugin-pwa`는 선택 peer 의존성).
- 타입은 `define`으로 넣은 값이라 서비스가 `ImportMetaEnv`에 한 줄 선언합니다. 가상 모듈보다 코드가 적고 시험(Vitest)에서도 `import.meta.env`로 바로 덮어쓸 수 있습니다.

## Vite 없이 버전 id 얻기

```ts
import { resolveAppVersion } from '@sch0718/vite-app/version';

const version = resolveAppVersion(undefined, process.env, undefined, { dirty: true });
```

이 진입점은 Node에서 바로 씁니다. `dirty: true`이면 Git의 작업 트리에 변경이 있을 때 커밋 SHA에 빌드 시각을 붙입니다. 인자나 환경변수에서 얻은 id는 그대로 씁니다.

라이선스: [PolyForm Noncommercial 1.0.0](./LICENSE)
