# 게임·서비스 중복 구현 모으기 구현 계획

> 구현은 Codex CLI가 한다. 설계: `docs/superpowers/specs/2026-12-13-toolkit-common-design.md`(이하 「설계」). 각 작업은 설계의 해당 절을 그대로 따른다. 이 문서는 파일·순서·검증만 적는다.

**목표:** 새 패키지 3개(offline-pack, sfx-synth, cdp-harness)와 기존 패키지 4개(app-update, vite-app, firebase-session/worker, motion-kit) 확장.

## 전체 제약

- 원본(소비자) 저장소는 읽기만 한다: `~/01.workspace/01.repositories/{belorn,eastern-tactics,landmark,shuttle-rush}`, `~/01.workspace/10.repository/gazua`. 고치지 않는다.
- 최소 코드: 동작을 지키는 데 필요한 것만. 설계에 없는 옵션·추상화·의존성을 더하지 않는다. 런타임 의존성 0(새 패키지 모두).
- 브라우저 진입점(offline-pack 기본·`/sw`, sfx-synth 기본·`/presets`, app-update)은 dist에 bare import가 없어야 한다(상대 경로만).
- 새 패키지 틀은 `packages/seen-store`를 본뜬다: `package.json`(ESM, `sideEffects: false`, `exports`, `files: ["dist","LICENSE"]`, 같은 `build`·`check:package` 스크립트, `publishConfig`), `tsconfig.build.json`, `src/*.ts`, `src/*.test.ts`, `README.md`(한국어). 버전은 `0.0.0`으로 두고 changeset으로 0.1.0을 낸다.
- Node 전용 패키지(cdp-harness, offline-pack `/build`)는 `engines.node >=22`를 적는다(motion-kit처럼).
- 시험은 vitest(`packages/*/src/**/*.test.ts`, node 환경). 브라우저 API는 작은 가짜 객체로 주입해 시험한다. 같은 동작을 여러 층에서 시험하지 않는다.
- 사용자에게 보이는 문서·주석·커밋 메시지는 한국어.
- 커밋은 작업마다 하나. 커밋 메시지 끝에 `Co-Authored-By: Codex <noreply@openai.com>`를 붙인다.
- 상위 세션이 Codex 실행 전에 `pnpm install`을 해 둔다(기존 의존성). 새 패키지를 더하면 `pnpm-lock.yaml`에 importer 항목이 필요하다(CI는 `--frozen-lockfile`). Codex는 손대지 않고 상위 세션이 `pnpm install`로 갱신한다.
- 각 작업의 검증에 `pnpm exec eslint packages/<패키지>`와 `pnpm --filter <패키지> build`를 포함한다(빌드가 샌드박스에서 막히면 건너뜀).
- 네트워크가 막혀 `pnpm install`이 안 될 수 있다. 새 의존성을 더하지 않으므로 설치는 필요 없다. 시험·빌드가 샌드박스 탓에 실패하면 그대로 두고 다음 작업으로 간다(상위 세션이 돌린다).

---

### 작업 1: `@sch0718/offline-pack` (설계 1절)

**파일:**

- 만들기: `packages/offline-pack/{package.json,tsconfig.build.json,README.md}` — tsconfig.build는 `/build`가 `node:` 모듈을 쓰므로 `packages/license-notices/tsconfig.build.json`처럼 `types: ["node"]`.
- 만들기: `packages/offline-pack/src/index.ts`(페이지), `src/sw.ts`(워커), `src/build.ts`(Node), `src/list.ts`(목록 형식 타입·검사 `parseList`, 페이지가 씀)
- 시험: `src/index.test.ts`, `src/sw.test.ts`, `src/build.test.ts`
- `exports`: `"."`, `"./sw"`, `"./build"`.

**인터페이스(설계 그대로):**

- `writeOfflineList({ dir, skip, version? }): Promise<{ version: string; files: number; bytes: number }>`
- `serveOffline({ prefix, pass }: { prefix: string; pass: RegExp }, scope?: ServiceWorkerScopeLike): void` — `lib`에 WebWorker를 넣지 말고 필요한 모양만 지역 타입으로 선언한다. `scope` 기본값은 `globalThis`.
- `createOfflinePack({ prefix, hashHeader, sw = 'sw.js', onProgress? })` → `{ state, partial, size, download, update, remove, register }`. `register()`는 `navigator.serviceWorker.register(sw, { type: 'module' })`. 공개 옵션은 설계 그대로다(시험용 주입 인자를 공개하지 않는다). 시험은 `vi.stubGlobal`로 `caches`·`fetch`·`navigator`·`document`를 바꾼다.
- 타입: `OfflineState = { version, cache, at, files, bytes }`, `OfflineProgress = { done, total, bytes, size, failed }`.

**구현 참고(읽기만):** `belorn/sw.js`, `eastern-tactics/sw.js`, `belorn/scripts/offline-list.mjs`, `eastern-tactics/scripts/offline-list.mjs`, `belorn/game.js:6185-6303`, `eastern-tactics/src/offline.js`.

**시험(꼭 지킬 동작):**

- build: 임시 폴더에 파일·숨김 파일·`skip`에 맞는 폴더를 만들고, 행이 정렬된 `[경로, sha1-12, 바이트]`인지, 건너뛴 폴더 안 파일이 없는지, `version` 없을 때 eastern-tactics와 같은 값(각 행을 공백으로, 행 사이를 개행으로 이은 문자열의 sha1-12, `scripts/offline-list.mjs:30`)·있을 때 그 값인지, 같은 폴더에 두 번 만들어도(첫 `offline.json`은 `skip`으로 빠짐) 버전이 같은지, `offline.json`이 써졌는지.
- sw: 가짜 scope로 fetch 처리기를 얻어 — `pass`·no-store·POST·다른 출처는 `respondWith` 안 부름; 메타 없음 → 네트워크; 메타 있음 → `''`·`dir/`는 `index.html`, 확장자 없는 경로는 못 찾으면 `.html`; 캐시에 없으면 네트워크.
- 페이지: 가짜 caches(Map 기반)·fetch로 — 첫 받기 후 메타 `state` 기록·옛 판 캐시 삭제; 해시가 다르면 `false`이고 메타 그대로; 빈 목록·잘못된 행 거절; 같은 해시면 옛 판에서 복사(fetch 안 함); 진행 중 두 번 부르면 같은 Promise; 받은 판과 같은 버전이면 아무것도 쓰지 않음; 실패해도 메타와 지금 판 캐시 내용이 그대로; 잠금 이름이 `prefix` 끝 `-`를 뺀 값; `update()` 네 가지 값; `remove()`가 prefix 캐시를 지우고 `sw`로 끝나는 등록만 `unregister`; 워커 대기: `installing`이 `activated`가 될 때까지 기다림, 10초 넘으면 실패.
- 워커 활성 대기 시간 제한은 가짜 타이머(`vi.useFakeTimers`)로.

**검증:** `pnpm vitest run packages/offline-pack`, `pnpm typecheck`. 커밋: `feat(offline-pack): 오프라인 받기 패키지`.

### 작업 2: `@sch0718/sfx-synth` (설계 2절)

**파일:**

- 만들기: `packages/sfx-synth/{package.json,tsconfig.build.json,README.md,THIRD_PARTY_NOTICES.md}`, `src/index.ts`, `src/types.ts`, `src/presets.ts`, `src/index.test.ts`
- `files`에 `THIRD_PARTY_NOTICES.md` 추가. `exports`: `"."`, `"./presets"`.

**내용:**

- `src/index.ts`: `belorn/sfx-synth.js`를 타입만 붙여 옮긴다. 계산 순서·상수를 한 글자도 바꾸지 않는다(소리가 바뀌면 안 됨). 머리말 주석에 출처(plinkfx, 커밋 7e5f6a4 = npm 0.3.0)와 MIT 전문을 그대로 둔다. 린트(`no-unused-expressions`)에 걸리는 쉼표 표현식(원본 217행 등)은 순서를 지킨 채 두 문장으로 푼다. 타입(`Sound`, `Layer`, `Wave`, `RenderOptions`)은 plinkfx `src/core/types.ts`(gh로 받아 읽기: `gh api 'repos/maximilianfeix/plinkfx/contents/src/core/types.ts?ref=7e5f6a4' --jq .content | base64 -d`, 네트워크가 안 되면 원본 JS에서 쓰는 필드로 만든다)를 따르고 `Knobs = typeof NEUTRAL` 모양.
- `src/presets.ts`: `belorn/editor/sfx-presets.js`의 `CATS`·`PRESETS`를 그대로(머리 주석 유지, CC0 표기). 큰 데이터라 타입은 `{ id: string; cat: string; desc: string; sound: Sound }[]` 하나로 단다.
- `THIRD_PARTY_NOTICES.md`: plinkfx MIT 전문(저작권 줄 포함)과 「소리 정의는 CC0 1.0」 안내, 출처 주소·커밋.
- README: 쓰는 법, 출처·라이선스, plinkfx를 의존하지 않는 이유(설계 2절 세 가지), 프리셋은 `editor/`에 두라는 안내.

**시험:** 원본과 같은 소리인지가 핵심. 원본 `belorn/sfx-synth.js`를 시험에서 직접 import하지 말고(저장소 밖), 지금 원본으로 뽑은 기준값을 시험에 넣는다: 프리셋 3개(`click`, `plink`, 아무 `echo`·`verb` 있는 것 하나)를 `render(sound, { seed: 1 })`(원본의 옵션 이름을 확인해 맞춘다)로 렌더해 길이와 앞 8개·합계(소수 6자리)를 고정. 기준값은 원본 JS를 Node로 한 번 돌려 얻는다. `edit`는 노브 하나씩 바꿔 기대 필드, `isNeutral(NEUTRAL)`이 true. `PRESETS.length === 274`.

**검증:** `pnpm vitest run packages/sfx-synth`. 커밋: `feat(sfx-synth): 효과음 합성 엔진·프리셋 패키지`.

### 작업 3: `@sch0718/cdp-harness` (설계 3절)

**파일:** `packages/cdp-harness/{package.json,tsconfig.build.json,README.md}`, `src/index.ts`, `src/serve.ts`, `src/chrome.ts`, `src/index.test.ts`. `exports`: `"."`. tsconfig.build의 `types`는 `["node"]`.

**인터페이스:** 설계 3절 블록 그대로 — `findChrome`, `serveDir`, `launch({ args?, timeout? }) → Browser`, `Browser.newTab(url?, { ready? })`, `Tab`, `waitFor`.

**구현 참고:** `belorn/scripts/lib/browser.mjs` 전체(프로필 정리·신호 처리 포함, 접두어만 `cdp-harness-`), `eastern-tactics/scripts/check-editor-ui.mjs:240-290,420-440,520-540`(Target.createTarget·브라우저 WebSocket), `check-offline.mjs:22-200`(`evaluate(fn,...args)`·명령 기한), `measure-bubbles.mjs`.

- 새 탭: `browser.send('Target.createTarget', { url: 'about:blank' })` → `/json/list`에서 그 `targetId`의 `webSocketDebuggerUrl`로 접속. 탭 연결마다 `Runtime.enable`·`Page.enable`.
- 내용 형식 표: 세 벌 합집합(`.html .js .mjs .css .json .webmanifest .webp .png .jpg .mp3 .svg`).

**시험:** `serveDir`(임시 폴더, 실제 http 요청): 폴더→`index.html`, 없는 파일 404, 범위 밖 403(`new URL`이 `../`를 정규화하므로 `%2e%2e%2f` 같은 인코딩 경로로 서버 판정에 닿게 한다), 형식 헤더, `handler`가 true면 그 응답. `findChrome`은 `CHROME` 환경변수가 있으면 그 값. Chrome을 띄우는 시험은 넣지 않는다.

**검증:** `pnpm vitest run packages/cdp-harness`. 상위 세션이 로컬 Chrome으로 `launch → newTab() → Page.addScriptToEvaluateOnNewDocument → goto → evaluate → tab.close → browser.close`를 한 번 돌려 확인한다. 커밋: `feat(cdp-harness): 헤드리스 Chrome 검사 도구 패키지`.

### 작업 4: `app-update` `beforeNotify` (설계 4절)

**파일:** `packages/app-update/src/version.ts`, `version.test.ts`, `README.md`.

- 옵션 `beforeNotify?: (version: string) => Promise<boolean>`. 순서: 응답 확인 → `v`가 새 id이고 `v !== seen` → (진행 중 확인 있으면 이 확인 건너뜀) → `beforeNotify` 결과가 false·예외면 끝(seen 안 바꿈) → `disposed`·`seen` 재확인 → `seen = v` → 기존 자동 새로고침/안내.
- 진행 중 플래그는 `check` 전체를 감싼다(가시성 이벤트로 겹쳐 불려도 하나만).

**시험:** false면 알리지 않고 다음 확인에서 다시 부름; 예외도 같음; true면 알림; 훅 대기 중 dispose → 알리지 않음; 훅 대기 중 두 번째 확인 → 한 번만 알림.
**검증:** `pnpm vitest run packages/app-update`. 커밋: `feat(app-update): watchVersion 알리기 전 갈고리 beforeNotify`.

### 작업 5: `vite-app` `/version` (설계 5절)

**파일:** `packages/vite-app/src/version.ts`(새), `src/appVersion.ts`(resolveAppVersion을 `./version.js`에서 import·re-export), `src/appVersion.test.ts`의 resolveAppVersion 시험은 `src/version.test.ts`로 옮김, `package.json`(`exports["./version"]`, `peerDependenciesMeta.vite.optional: true`), `README.md`.

- `resolveAppVersion(version?, env = process.env, git = (args) => execFileSync('git', args, …), opts: { dirty?: boolean } = {})`. git 기본 실행기는 인자 배열을 받는다. HEAD는 `git(['rev-parse','HEAD'])`, dirty면 `git(['status','--porcelain'])`가 공백 아닌 출력이면 `${sha}-${Date.now()}`. status 실행이 실패하면 접미사 없이.

**시험:** dirty 끔/켬·깨끗함/더러움, 환경변수 id에는 접미사 없음, 기존 `() => string` 실행기도 동작.
**검증:** `pnpm vitest run packages/vite-app`. 커밋: `feat(vite-app): Vite 없이 쓰는 버전 id 진입점과 dirty 접미사`.

### 작업 6: `firebase-session/worker` 도우미 (설계 6절)

**파일:** `packages/firebase-session/src/worker/helpers.ts`(새), `helpers.test.ts`, `worker/index.ts`(내보내기 추가), `packages/firebase-session/README.md`.

- `defaultDeps(fetchImpl = fetch)`, `errorResponse(err, log?)`, `normalizeAccount(raw)`, `parseAdminAccounts(raw?)`, `isAdmin(raw, account)`, `sessionAuthFromEnv(env, deps, options)`와 타입 `SessionEnv`, `SessionDeps`, `SessionAuthFromEnvOptions`.
- `sessionAuthFromEnv`: 값 `trim()`, 빈 값은 `undefined`. 단 `projectId`(필수 string)는 정리한 값 또는 `''`. `fake`가 있으면 카카오·네이버 clientId/secret을 `fake.clientIds`·`fake.clientSecret`로, keys·fetch를 `fake`의 것으로. `isAllowed` 등 덮어쓰기는 주었을 때만 넣는다(`exactOptionalPropertyTypes` 주의). 허용 목록은 열지 않는다, DB 검사 없음.

**시험:** errorResponse 세 경우(상태·본문·log 호출); normalizeAccount(`KaKao : dev-admin` → `kakao:dev-admin`, `Google:A@B.com` → `google:a@b.com`, `A@B.com` → `a@b.com`, `naver:AbC` 대소문자 보존); isAdmin 참·거짓; sessionAuthFromEnv가 만든 인증이 기본으로 허용 목록 밖을 거절하고 `isAllowed: () => true`면 허용(기존 시험의 가짜 D1·토큰 도우미를 재사용, `session.test.ts` 참고).
**검증:** `pnpm vitest run packages/firebase-session`. 커밋: `feat(firebase-session): Worker 운영 deps·오류 응답·관리자 목록·환경변수 세션 인증 도우미`.

### 작업 7: `motion-kit` `helpDocs` (설계 7절)

**파일:** `packages/motion-kit/src/help.ts`(새), `src/index.ts`(내보내기), `src/index.test.ts` 또는 `src/help.test.ts`, `README.md`.

- 원본: `gazua/scripts/motion/help.mjs:19`(`plain`)·`95-166`, `landmark/scripts/motion/help.mjs:36`·`115-182`. 시험에 백틱이 든 제목의 alt 변환을 넣는다. 출력은 gazua 판 문자열과 같게(앱 이름·명령만 바꿈). `docsBase`가 있을 때만 팁의 `](../경로)`를 `](${docsBase}경로)`로.
  **시험:** 앱 이름·명령이 들어감, alt 이스케이프, docsBase 유무, content가 TS 모듈 문자열.
  **검증:** `pnpm vitest run packages/motion-kit`. 커밋: `feat(motion-kit): 도움말 글 렌더러 helpDocs`.

### 작업 8: 저장소 공통(설계 8절)

**파일:**

- `README.md` 패키지 표에 세 줄 추가, app-update·vite-app·firebase-session·motion-kit 설명 갱신, 「쓰는 도구」에 plinkfx 한 줄(별 165, 2026-12-13 확인, 이식만·의존 안 함).
- `.size-limit.json`: `@sch0718/offline-pack`(`dist/index.js`, `{ createOfflinePack }`), `@sch0718/offline-pack/sw`(`dist/sw.js`, `{ serveOffline }`), `@sch0718/sfx-synth`(`dist/index.js`, `{ render }`). 한도는 일단 `3 kB`·`1 kB`·`4 kB`로 두고 상위 세션이 실측으로 맞춘다.
- `fixtures/yarn1-ts6/index.ts`·`fixtures/pnpm-ts59/index.ts`: offline-pack·sfx-synth·app-update(`beforeNotify`)·firebase-session 새 함수 import와 간단한 사용. `fixtures/pnpm-ts59/node.ts`와 `fixtures/yarn1-ts6/index.ts`(TS 6, node 타입 있음) 둘 다: cdp-harness, offline-pack/build, vite-app/version, motion-kit helpDocs.
- `scripts/check-relative-imports.mjs`(새): 브라우저 진입점 목록(스크립트 안 상수: `packages/offline-pack/dist/index.js`, `packages/offline-pack/dist/sw.js`, `packages/sfx-synth/dist/index.js`, `packages/sfx-synth/dist/presets.js`, `packages/app-update/dist/index.js`)에서 시작해 상대 import를 따라가며, 정적 `import … from`, 부수 효과 `import '…'`, `export … from`, 문자열 인자 `import('…')`의 지정자가 모두 `./`·`../`인지 확인한다(셸 glob 쓰지 않음). `verify`의 `check:package` 뒤에 `node scripts/check-relative-imports.mjs`를 넣는다.
- `playwright.config.ts`: `projects`에 `{ name: 'offline-pack', testDir: './packages/offline-pack/test/browser', use: devices['Desktop Chrome'] }`를 더하고 기존 두 project에는 `testDir: './packages/ui-svelte/test/browser'`를 옮겨 단다.
- `packages/offline-pack/test/browser/offline.spec.ts`: 목록은 `writeOfflineList({ dir, skip: /^(offline\.json|sw\.js|lib\/sw\.js)$/ })`처럼 `offline.json`을 빼고 만든다. 임시 폴더에 작은 사이트(`index.html`이 `/lib/index.js` 들여와 `createOfflinePack` 사용, `sw.js`는 `serveOffline`)를 만들고 빌드된 dist를 복사, `node:http`로 띄움. 첫 받기 → 서버 끄고 새로고침해도 뜸 → 다시 켜고 한 파일 바꿔 `offline.json` 다시 쓰고 `update()`가 `'updated'`이고 바뀐 파일만 다시 받음(요청 기록) → `remove()` 뒤 등록 0. `pnpm test:browser`에서만 돈다.
- `.changeset/*.md`: offline-pack·sfx-synth·cdp-harness minor(첫 버전), app-update·vite-app·firebase-session·motion-kit minor. 한국어 한두 줄씩.
- `eslint.config.mjs`: 새 패키지에서 린트 오류가 나면 설정이 아니라 코드를 고친다.

- 인계 메모(`~/.claude/fanout-notes/2026-12-13-toolkit-common/toolkit-handoff.md`)는 병합·발행 뒤 상위 세션이 쓴다(설계 9·65·111·118행의 인계 항목 포함). Codex 작업 아님.

**검증:** 상위 세션이 `pnpm install`(잠금 파일 갱신), `pnpm run verify`, `pnpm compat`, `pnpm test:browser --project offline-pack`을 돌린다. 커밋: `chore: 새 패키지 크기 한도·호환 시험·changeset`.
