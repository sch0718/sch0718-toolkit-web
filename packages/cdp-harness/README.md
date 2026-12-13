# @sch0718/cdp-harness

정적 사이트를 띄우고 Chrome DevTools 프로토콜로 화면을 검사합니다. Node 22 이상과 설치된 Chrome이 필요합니다. `CHROME` 환경변수로 실행 파일을 지정할 수 있습니다.

```ts
import { launch, serveDir } from '@sch0718/cdp-harness';

const server = await serveDir('site', { port: 8080 });
const browser = await launch();
try {
  const tab = await browser.newTab();
  try {
    await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.inspect = true;' });
    await tab.goto('http://127.0.0.1:8080/');
    console.log(await tab.evaluate(() => document.title));
    await tab.screenshot('screen.png');
  } finally {
    await tab.close();
  }
} finally {
  await browser.close();
  server.close();
}
```

`newTab(url, { ready })`에 주소를 주면 바로 이동합니다. `ready`는 페이지가 준비되면 참이 되는 JavaScript 식입니다. 기본값은 `document.readyState === "complete"`입니다. `tab.on(event, fn)`은 구독을 해제할 함수를 돌려주고, `browser.send`는 브라우저에 직접 CDP 명령을 보냅니다.

`launch({ timeout, requestTimeout })`: `timeout`은 Chrome 시작·페이지 열기 대기, `requestTimeout`(기본은 `timeout`)은 CDP 요청 하나의 대기입니다. 오래 걸리는 `evaluate`가 있으면 `requestTimeout`만 늘립니다. `goto`는 열린 페이지가 곧바로 스스로 새로고침해도 멈추지 않습니다. 새로고침 뒤의 상태가 필요하면 `newTab(url, { ready })`의 `ready` 식으로 그 상태를 기다립니다.

`serveDir`의 `handler(req, res, url)`가 참을 돌려주면 해당 응답을 사용합니다. `waitFor(check, { timeout, interval, label })`은 검사 값이 참이 될 때까지 기다립니다.
