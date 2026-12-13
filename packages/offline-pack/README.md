# @sch0718/offline-pack

정적 사이트의 파일을 받아 서비스 워커로 오프라인에서 엽니다. 지금 판과 해시가 같은 파일은 다시 받지 않습니다.

빌드가 끝나면 Node 22 이상에서 오프라인 목록을 만듭니다. `skip`에서 디렉터리는 끝에 `/`를 붙여 검사합니다. `skip`에는 `offline.json`을 꼭 넣습니다. 빠지면 옛 목록이 목록에 들어가 받기가 늘 실패합니다.

```ts
import { writeOfflineList } from '@sch0718/offline-pack/build';

await writeOfflineList({ dir: 'site', skip: /^(?:offline\.json$|sw\.js$|editor\/)|(?:^|\/)\./ });
```

사이트에 `dist/index.js`, `dist/list.js`, `dist/sw-classic.js`와 `LICENSE`를 같은 폴더로 복사합니다(번들러 없이 쓸 때도 `LICENSE`를 함께 둡니다). 페이지에서 받은 판이 있을 때 워커를 다시 등록합니다. 페이지와 `sw.js`는 워커 범위의 루트에 둡니다. 캐시 키를 페이지는 문서 주소로, 워커는 등록 범위로 만들기 때문입니다.

```js
import { createOfflinePack } from './lib/offline-pack/index.js';

const offline = createOfflinePack({ prefix: 'game-offline-', hashHeader: 'x-game-hash' });
if (await offline.state()) await offline.register();
```

`sw.js`는 클래식 워커로 등록합니다. 받아 둔 기기의 옛 페이지가 같은 `sw.js`를 클래식으로 등록하므로, 여기에 `import`를 쓰면 평가가 실패해 옛 판에 멈춥니다. `importScripts`로 `sw-classic.js`(전역 `serveOffline`)를 읽고, 같은 캐시 접두어와 온라인으로 처리할 경로를 지정합니다. `pass`는 사이트마다 다릅니다(로그인·API·관리자 파일 등).

```js
importScripts('./lib/offline-pack/sw-classic.js');

serveOffline({ prefix: 'game-offline-', pass: /^(?:api\/|offline\.json$|sw\.js$)/ });
```

`size()`는 목록의 전체 바이트 수를 돌려줍니다. `download()`는 오프라인 파일을 받고, `update()`는 기존 판이 있을 때 새 판을 받습니다. `partial()`은 받다 만 캐시가 있는지 확인하고, `remove()`는 캐시와 워커 등록을 지웁니다.
