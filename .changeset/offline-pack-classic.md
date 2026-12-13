---
'@sch0718/offline-pack': minor
---

워커를 클래식으로 등록하고, `importScripts`로 읽는 `sw-classic.js`를 함께 배포합니다. 받아 둔 기기의 옛 페이지가 같은 `sw.js`를 클래식으로 등록해 module 워커면 옛 판에 멈추던 문제를 고칩니다. `AbortSignal.timeout`·정적 `Response.json`을 쓰지 않아 iOS 15·16에서도 받을 수 있습니다.
