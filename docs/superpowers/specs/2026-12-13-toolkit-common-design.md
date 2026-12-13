# 게임·서비스 중복 구현 모으기 설계 (2026-12-13)

전제: 만드는 사람 1명, 개인 취미 서비스·게임(소수 사용자, 무료 운영). 근거는 `~/.claude/fanout-notes/2026-12-13-toolkit-common/survey.md`(파일:행). 소비자 저장소는 이번에 고치지 않는다(2단계).

원칙: 지금 두 곳 이상이 실제로 쓰는 동작만 옮긴다. 한쪽에만 있던 분기는 필요한 것만 남긴다. 쓰는 곳 없는 옵션은 만들지 않는다.

## 번들러 없는 소비자

belorn·eastern-tactics는 번들러 없이 `site/`를 그대로 배포한다. 그래서 브라우저 진입점은 모두 **상대 경로 import만 쓰는 ESM**(외부 패키지 import 없음)으로 만든다. 소비자는 `node_modules/@sch0718/<패키지>/dist/*.js`를 `site/` 아래 폴더로 복사해 상대 경로로 들여온다(belorn `build-site.sh:45-48`이 firebase-session을 복사하는 방식과 같다). 오프라인 목록이 `vendor/`를 빼므로, 오프라인에서도 필요한 파일(offline-pack, sfx-synth의 `render` 쪽)은 `vendor/`가 아닌 곳(예: `site/lib/<패키지>/`)에 둔다고 인계 메모에 적는다. 또 belorn은 D1 설정이 없으면 `npm ci`를 건너뛰고 정적 빌드만 하므로(`deploy.yml:43-63`, `scripts/deploy.sh:8-18`), 정적 전용 배포에서도 패키지를 설치하도록 바꾼다는 것도 인계 메모 항목이다.

## 1. 새 `@sch0718/offline-pack`

두 게임의 설계가 같다: 메타 캐시 `<prefix>meta`의 `state` 항목 = `{version, cache, at, files, bytes}`, 판 캐시 `<prefix><version>`, `offline.json` = `{version, files: [[경로, sha1 앞 12자, 바이트]]}`, 해시 헤더로 안 바뀐 파일 재사용, 동시 6개.

### `/build` (Node)

```ts
writeOfflineList({ dir, skip, version? }): Promise<{ version: string; files: number; bytes: number }>
```

- `dir` 아래를 걸으며 `skip`(정규식)에 맞는 파일과 폴더(`경로/`로 시험)를 건너뛴다. 폴더째 건너뛰어 불필요한 읽기를 줄인다(eastern-tactics 방식).
- 경로 정렬, 행 `[경로, sha1-12, 바이트]`.
- `version`을 주면 그 값(belorn: `version.json` 값), 없으면 행 전체의 sha1-12(eastern-tactics). 버전 id 출처 차이는 이 옵션 하나로 받는다.
- `dir/offline.json`에 쓴다. 로그는 소비자가 돌려받은 값으로 찍는다.

### `/sw` (서비스 워커)

```ts
serveOffline({ prefix, pass }, scope = self): void
```

- `install`→`skipWaiting`, `activate`→`clients.claim`, `fetch` 처리기를 단다.
- GET이 아니거나 `cache: 'no-store'`이거나 다른 출처·범위 밖이거나 `pass`(범위 기준 상대 경로 정규식)에 맞으면 손대지 않는다.
- 받은 판(메타 `state`)이 있으면 그 캐시에서 찾고, 없으면 네트워크. 경로 해석은 eastern-tactics 쪽(빈 경로·`/`로 끝나면 `index.html`, 확장자 없는 경로에 못 찾으면 `.html`)으로 한다. belorn 경우를 포함한다.
- 소비자의 `sw.js`는 `import { serveOffline } from './lib/offline-pack/sw.js'; serveOffline({ prefix, pass: /…/ });` 두 줄이 된다. 그래서 워커는 **module 형식**으로 등록한다(페이지 쪽이 `{type: 'module'}`로 등록). module 워커를 못 쓰는 브라우저에서는 등록이 실패하고 받기가 「받지 못함」으로 끝날 뿐 게임은 온라인으로 돈다.
- 클래식에서 옮겨 갈 때(헤드리스 Chrome으로 확인): 기존 클래식 등록은 새 페이지가 `{type: 'module'}`로 `register`를 부르면 그 자리에서 module 워커로 바뀐다(형식이 다르면 갱신). 그래서 `register()`는 매번 `{type: 'module'}`을 넘긴다. 그 전까지는 탐색 때의 자동 갱신이 새 `sw.js`를 클래식으로 읽다 실패해 옛 워커가 그대로 돈다. 배포 전에 열어 둔 탭은 옛 코드라 클래식으로 등록하다 실패하고, 그 탭에서 받기는 「받지 못함」으로 끝난다. 새로 고치면 풀리므로 따로 막지 않는다.

### 기본 진입점(페이지)

```ts
createOfflinePack({ prefix, hashHeader, sw?: 'sw.js', onProgress? }): {
  state(): Promise<OfflineState | null>;   // 판 캐시가 실제로 있을 때만
  partial(): Promise<boolean>;             // 받은 판은 없는데 받다 만 캐시가 남았는지
  size(): Promise<number>;                 // 목록 합계 바이트
  download(): Promise<boolean>;            // 이미 받는 중이면 같은 Promise
  update(): Promise<'none' | 'current' | 'updated' | 'failed'>;
  remove(): Promise<void>;
  register(): Promise<void>;               // 받은 판이 있을 때 페이지 열면서 부른다
}
```

- 진행: `onProgress({done, total, bytes, size, failed})`를 시작·20개마다·끝에 부른다. UI 문구는 게임에 둔다.
- 목록 검사: eastern-tactics의 행 검사(경로에 `:\?#`·`.`·`..`·빈 조각 금지, 해시 12자 16진, 바이트 정수)를 쓴다. 파일이 하나도 없는 목록은 거절한다(빈 판이 받은 판을 바꾸지 않게). `version`은 빈 문자열이 아닌 문자열이면 된다(belorn은 커밋 SHA라 12자 규칙을 걸지 않는다).
- 파일 하나: 새 캐시에 같은 해시가 있으면 건너뜀 → 옛 판 캐시에 같은 해시가 있으면 복사 → `fetch(no-store, 120초 제한)`, `ok`가 아니거나 SHA-1 앞 12자가 다르면 실패(와이파이 로그인 페이지 막기). 리디렉션은 따라가고 원래 경로를 키로 둔다. `content-encoding`·`content-length`·`transfer-encoding` 헤더를 지우고 해시 헤더를 붙인다. belorn의 `index.html`→`./` 특별 처리와 `redirected` 검사는 해시 검사로 충분해 뺀다.
- 받기 순서(eastern-tactics): `navigator.storage.persist()` 시도, 6개 동시, 실패가 하나라도 있으면 상태를 바꾸지 않고 `false`. 워커 등록 후 **방금 등록한 워커가 켜질 때까지** 10초 기다림(`reg.installing ?? reg.waiting`이 있으면 그 워커가 `activated`가 될 때까지, 없으면 `reg.active`가 있을 때 성공. eastern-tactics `enableWorker()`는 `reg.active`가 있으면 새 워커를 기다리지 않고 바로 성공하므로 이 순서로 바꾼다), 판 캐시가 아직 있는지 확인, 메타 `state` 기록(판을 바꾸는 유일한 순간), 옛 판 캐시 삭제.
- 여러 탭: `navigator.locks`가 있으면 `prefix`에서 끝의 `-`를 뺀 이름(`redmoon-offline-` → `redmoon-offline`, eastern-tactics 지금 잠금 이름과 같아 옛 탭과도 직렬화된다)으로 받기·지우기를 묶는다(없으면 그냥 실행). 이름을 옵션으로 받지 않는다.
- 받은 판과 목록 버전이 같으면 `download()`는 아무것도 쓰지 않고 `true`다(지금 판 캐시에 새 파일을 섞지 않게).
- `update()`: 받은 판 없음 → `'none'`, 목록 버전이 같음 → `'current'`, 받기 성공 → `'updated'`, 실패 → `'failed'`. belorn은 `beforeNotify`에서 `'failed'`가 아니면 알리고, eastern-tactics는 `'updated'`일 때 「새 판을 받았습니다」를 띄운다.
- `remove()`: `prefix`로 시작하는 캐시를 모두 지우고, 범위 안 등록 중 스크립트 주소가 `sw` 경로로 끝나는 등록을 해제한다(eastern-tactics 동작 유지. 지운 뒤 요청마다 워커가 끼지 않게). 그래서 페이지는 받은 판이 있을 때만 열면서 `register()`를 부른다(belorn은 지금 늘 등록하므로 2단계에서 바꾼다).
- 차이를 받는 옵션은 `prefix`, `hashHeader`, `sw`, `pass`(워커), `version`(목록) 뿐이다. 기존 사용자의 캐시를 그대로 쓰도록 이름은 게임이 지금 값을 준다(`belorn-offline-`/`x-belorn-hash`, `redmoon-offline-`/`x-redmoon-hash`).

## 2. 새 `@sch0718/sfx-synth`

- 두 게임의 `sfx-synth.js`(주석 1·3행만 다름)를 TypeScript로 옮긴다: `render`, `rng`, `edit`, `NEUTRAL`, `isNeutral`. 소리 정의 타입(`Sound`, `Layer`)은 plinkfx `src/core/types.ts`에서 옮긴다.
- `/presets`: `CATS`, `PRESETS`(274개). 데이터는 belorn ESM 판을 그대로.
- 인계 메모 항목: 프리셋(`dist/presets.js`)은 `site/lib/`가 아니라 관리자 전용·오프라인 목록 밖인 `editor/` 아래에 복사한다(`lib/`에는 `render` 쪽 파일만). eastern-tactics는 지금 프리셋을 클래식 Blob 스크립트로 실행하므로(`src/editor-entry.js:26-48`) ESM을 읽도록 로딩을 바꾼다: 인증 헤더를 붙인 지금 요청으로 받아 Blob에서 `import()`하고, 돌려받은 `CATS`·`PRESETS`를 `RM_EDITOR.sfxPresets`에 넣은 뒤 `editor.js`를 실행한다(`editor/editor.js:1-4`가 시작하자마자 그 전역을 읽는다).
- **출처·라이선스:** plinkfx(github.com/maximilianfeix/plinkfx, 커밋 7e5f6a4 = npm `plinkfx@0.3.0`, 별 165, 2026-12-13 확인). 코드는 MIT(재배포 허용, 저작권·허가 문구 유지 조건), 소리 정의는 CC0 1.0. 소스 머리말에 MIT 전문을 두고, 패키지에 `THIRD_PARTY_NOTICES.md`(MIT 전문·CC0 표기)를 넣어 `files`에 포함한다.
- **plinkfx를 의존하지 않는 이유(README에 적음):** 게임이 번들러 없이 파일 하나를 복사해 쓰는데 의존을 두면 bare import가 생긴다. 다섯 노브 `edit`(plinkfx `gallery/edit.ts`)는 npm에 없다. 합성 결과가 바뀌면 저장된 효과음 소리가 달라지므로 7e5f6a4에 고정한다.
- 크기 한도: `render`만 가져올 때 한도를 `.size-limit.json`에 둔다. 프리셋은 에디터 전용이라 한도를 두지 않는다.

## 3. 새 `@sch0718/cdp-harness` (Node 전용, 개발용)

belorn `scripts/lib/browser.mjs`를 기준으로, eastern-tactics 세 벌(check-offline, check-editor-ui, measure-bubbles)의 쓰임을 덮는 최소 API. 의존성 0, Node 22 이상 내장 `WebSocket`.

설치된 Chrome과 Node 내장 `WebSocket`으로 두 게임의 검사에 필요한 CDP 동작을 공용화하면 Playwright 의존성을 추가하거나 시험용 브라우저를 따로 내려받을 필요가 없다.

```ts
findChrome(): string | null      // CHROME 환경변수 → macOS 경로 → which google-chrome/chromium/chromium-browser
serveDir(root, { port = 0, host = '127.0.0.1', handler? }): Promise<http.Server>
launch({ args?, timeout? }): Promise<Browser>
waitFor(check, { timeout = 20_000, interval = 100, label? }): Promise<void>
Browser = { port, send(method, params), newTab(url?, { ready? }): Promise<Tab>, close() }
Tab = { send(method, params), on(event, fn): () => void, evaluate(exprOrFn, ...args), goto(url), screenshot(file), close() }
```

- `serveDir`: `handler(req, res, url)`가 true를 주면 처리한 것으로 본다(belorn과 같음, eastern-tactics의 API 흉내·gzip·리디렉션·포털 흉내는 이걸로). 경로 밖 요청 403, 없으면 404, 폴더는 `index.html`, `cache-control: no-store`, 내용 형식 표는 세 벌의 합집합.
- `launch`: belorn 그대로 Chrome을 띄운다(임시 프로필 `cdp-harness-*`, 종료·신호 때 정리, 버려진 옛 프로필 쓸기, `DevToolsActivePort`로 포트 읽기, 실패하면 Chrome·폴더 정리). 기본 인자는 belorn 값, `args`로 더한다(창 크기 등). 브라우저 WebSocket(`/json/version`)에 붙은 `Browser`를 돌려준다. `browser.send`는 브라우저 수준 명령(`Browser.setDownloadBehavior` 등, eastern-tactics check-editor-ui `429행`). 명령마다 `timeout`(기본 20초) 기한을 건다(eastern-tactics). `browser.close()`가 Chrome을 끄고 폴더를 지운다.
- `newTab(url?, { ready? })`: `Target.createTarget('about:blank')` 뒤 그 페이지 WebSocket에 붙는다. `url`이 없으면 이동하지 않아 첫 이동 전에 주입·이벤트 설정을 할 수 있다(check-editor-ui `257-270행`). `url`을 주면 `goto`까지 한다. `ready`는 `goto`가 기다릴 JS 식(기본 `document.readyState === "complete"`; belorn은 `… && !!window.__belorn`). `tab.close()`는 그 탭만 닫는다(`Target.closeTarget`). belorn의 `launch(url)` → `(await launch()).newTab(url, { ready })`, 끝낼 때 `browser.close()`로 바뀐다(2단계).
- `evaluate`: 문자열 식, 또는 함수와 인자(`(${fn})(...args)`, eastern-tactics 방식)를 받는다.
- `on(event, fn)`: CDP 이벤트 구독(다운로드·로드 이벤트를 기다리는 시험용).
- 소비자에만 있는 것(`ROOT`·`SITE`·`buildSite`·`lanAddress`)은 넣지 않는다.
- 시험: 순수 부분(`serveDir` 경로·형식, `findChrome` 환경변수)만 단위 시험. Chrome을 띄우는 시험은 CI에 넣지 않는다(Chrome이 없을 수 있음). 로컬에서 한 번 직접 확인한다.

## 4. `app-update` `watchVersion` 갈고리

```ts
beforeNotify?: (version: string) => Promise<boolean>
```

- 새 id를 알았고 아직 알리지 않았을 때, 알리기(자동 새로고침·`onUpdate`) 전에 부른다. `false`나 예외면 이번에는 알리지 않고 그 id를 「본 것」으로 적지 않는다(다음 확인에서 다시). belorn `game.js:6334-6338`과 같다.
- 기다리는 동안 다른 확인이 같은 id를 알리지 않도록, 진행 중인 확인이 있으면 새 확인을 건너뛴다.
- `beforeNotify`가 `true`로 끝나면 감시가 중단됐는지(`disposed`), 같은 id를 이미 알렸는지(`seen`) 다시 확인한다. 둘 중 하나라도 해당하면 그 확인을 끝낸다. 두 조건을 모두 통과한 뒤에만 id를 기록하고 알린다.
- `packages/app-update/src/version.test.ts`에서 `beforeNotify`를 기다리는 동안 감시를 멈춘 뒤 훅이 `true`로 끝나도 자동 새로고침과 `onUpdate`가 모두 실행되지 않는지 확인하는 시험을 추가한다. 훅을 기다리는 동안 같은 id에 대한 확인이 다시 요청돼도 한 번만 알리는지도 시험한다.
- 번들러 없는 사용: `dist/*.js`를 폴더째 복사하면 상대 import(`./gate.js` 등)만 있어 그대로 동작한다. 빌드 후 dist의 import가 모두 상대 경로인지 시험으로 확인한다(아래 「시험」).
- `.size-limit.json`의 `watchVersion` 한도를 넘으면 실제 크기 + 여유 몇 바이트로 올린다.

## 5. `vite-app` 버전 id (Vite 없이)

- `resolveAppVersion`을 `src/version.ts`로 옮기고 새 서브경로 `@sch0718/vite-app/version`으로 내보낸다(이 파일은 vite를 import하지 않음, 타입 포함). `appVersion.ts`는 거기서 가져다 다시 내보내 기존 import를 지킨다.
- `packages/vite-app/package.json`의 `peerDependencies.vite` 범위는 그대로 두고 `peerDependenciesMeta.vite.optional`을 `true`로 둔다(`vite-plugin-pwa`와 같은 방식). 버전 id만 쓰는 소비자에 Vite가 딸려 설치되지 않게 하기 위해서다.
- 네 번째 인자 `{ dirty?: boolean }`. `true`이고 id를 git에서 얻었을 때 `git status --porcelain` 출력이 비어 있지 않으면 `-<Date.now()>`를 붙인다(shuttle-rush `build.mjs:40-54`, belorn `build-site.sh:8-20`과 같음). 환경변수·인자로 받은 id에는 붙이지 않는다. `git` 인자 타입을 `(args: readonly string[]) => string`으로 넓혀 같은 실행기로 시험한다(기존 `() => string` 값도 그대로 넣을 수 있음).
- 셸 소비자(belorn)는 `node -e`로 부른다. 예는 인계 메모에.

## 6. `firebase-session/worker` 도우미

4개 소비자(belorn, eastern-tactics, landmark, gazua)에서 실제로 같은 것만.

- `defaultDeps(fetchImpl = fetch)`: `{ now, fetch, random, uuid, certs: googleCerts(fetch), socialKeys: socialKeys(fetch), log }`. 인증서 캐시를 살리려면 isolate당 한 번(모듈 최상위) 부르라고 문서에 적는다.
- `errorResponse(err, log?)`: `HttpError` → `json(status, errorBody(code, extra))`, `CertsUnavailableError` → 503 `certs-unavailable`, 그 밖 → `log?.(이름)` 후 500 `internal`. belorn은 지금 503 `unavailable`이라 2단계에서 바뀐다(인계 메모에 적음).
- `parseAdminAccounts(raw)`: 쉼표 목록 → `Set`. 항목 정규화 `normalizeAccount`: 콜론 앞뒤를 각각 `trim`하고, `kakao:`·`naver:`는 공급자만 소문자(계정 ID 대소문자 보존), `google:<이메일>`과 접두어 없는 이메일은 소문자. `isAdmin(raw, account)`는 같은 정규화로 비교한다. belorn(접두어 없는 이메일)·eastern-tactics(`google:` 접두어) 둘 다 같은 함수로 된다. eastern-tactics 검사 입력 `KaKao : dev-admin`을 회귀 시험에 쓴다.
- `sessionAuthFromEnv(env, deps, options)`: `env`의 `DB`, `FIREBASE_PROJECT_ID`, `ALLOWED_EMAILS`, `ALLOWED_ACCOUNTS`, `KAKAO_*`, `NAVER_*`(앞뒤 공백 제거)와 `deps`로 `createSessionAuth`+`socialLoginOptions`를 만든다. `options`: `sessionHeader`(필수), `redirectUris`(필수), `fake?`(`{keys, fetch, clientIds, clientSecret}`: 개발용 가짜 로그인), 그리고 `createSessionAuth` 옵션 중 `defaultLabel`·`socialProfile`·`googleSessionOnly`·`isAllowed` 덮어쓰기. 허용 목록은 열지 않는다: `ALLOWED_EMAILS`·`ALLOWED_ACCOUNTS`를 그대로 넘기고(패키지 기본: 빈 목록은 거절), `isAllowed`는 호출자가 줄 때만 쓴다. landmark의 「둘 다 미정의면 공개」, belorn·eastern-tactics의 `() => true`, gazua의 `allowMember`는 호출자가 넘긴다. `DB` 검사는 하지 않는다(landmark·eastern-tactics는 라우터가 먼저 검사한다. 도우미가 던지면 gazua `handler.ts:155`처럼 인자 자리에서 부르는 곳은 오류 변환 밖에서 터진다).
- 제공자 설정 공개(`providersFor` 등)·계정 이름 정하기는 소비자마다 달라 넣지 않는다.
- 크기 한도: 새 함수는 기존 `/worker` 한도 항목에 넣지 않고(이미 쓰는 서비스 번들 그대로), 한도 초과 시에만 조정.

## 7. `motion-kit` 도움말 렌더러

```ts
helpDocs({ appName, cmd, docsBase? }): {
  markdown(page): string;   // docs/help/<id>.md
  index(pages): string;     // docs/help/README.md
  content(pages): string;   // 앱 도움말 TS 모듈
}
```

- landmark·gazua `help.mjs`의 `plain`·`picture`·`renderHelpMarkdown`·`renderHelpIndex`·`renderHelpContent`를 옮긴다. SVG 그리기(`renderHelp`)는 앱마다 달라 넣지 않는다.
- 다른 곳은 값만: 앱 이름(`# 랜드마크 도움말`), 실행 명령(`yarn build:motion`/`corepack pnpm build:motion`), `docsBase`(gazua: 팁의 `](../…)`를 GitHub 주소로; 없으면 바꾸지 않음). 생성 안내 주석과 alt `esc`는 gazua 쪽(더 안전)으로 통일한다.
- 페이지 타입 `HelpPage = { id, title, lead: string[], steps: {title, sub}[], tips: string[] }`.

## 8. 문서·검사

- README 패키지 표에 세 패키지, 바뀐 기능 한 줄씩. 「쓰는 도구」에 plinkfx 출처를 적는다.
- `.size-limit.json`: offline-pack(기본·`/sw`), sfx-synth `render`. 한도는 실제 크기 + 약 10%.
- `fixtures/yarn1-ts6/index.ts`(TS 6)와 `fixtures/pnpm-ts59`에 새 패키지·새 API import를 넣는다. 게임(JS)은 fixture가 없어 TS 6·5.9 두 조건에서 선언 파일만 확인한다. cdp-harness·`/build`처럼 Node 전용은 `node.ts`쪽에.
- changeset: 새 패키지 3개 minor(0.1.0), app-update·vite-app·firebase-session·motion-kit minor.
- 시험: 패키지마다 동작을 지키는 만큼(아래 계획). 같은 동작을 여러 층에서 시험하지 않는다. 빌드 후 브라우저 진입점 dist에 bare import가 없는지 `scripts/`의 작은 검사로 본다(번들러 없는 소비자 보장).

## 범위 밖

소비자 저장소 수정, 저장 동기화·입력·오디오 시작 공용화(`survey.md` 「옮기지 않기로 한 것」).
