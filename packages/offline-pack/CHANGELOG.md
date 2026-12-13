# @sch0718/offline-pack

## 0.2.0

### Minor Changes

- [#57](https://github.com/sch0718/sch0718-toolkit-web/pull/57) [`c50748e`](https://github.com/sch0718/sch0718-toolkit-web/commit/c50748ee1bdeebed20c8e0a0599098a7c83b512e) Thanks [@sch0718](https://github.com/sch0718)! - 워커를 클래식으로 등록하고, `importScripts`로 읽는 `sw-classic.js`를 함께 배포합니다. 받아 둔 기기의 옛 페이지가 같은 `sw.js`를 클래식으로 등록해 module 워커면 옛 판에 멈추던 문제를 고칩니다. `AbortSignal.timeout`·정적 `Response.json`을 쓰지 않아 iOS 15·16에서도 받을 수 있습니다.

## 0.1.0

### Minor Changes

- [#56](https://github.com/sch0718/sch0718-toolkit-web/pull/56) [`6510433`](https://github.com/sch0718/sch0718-toolkit-web/commit/6510433a160721f7ae113cc400d4bb47d957ebc2) Thanks [@sch0718](https://github.com/sch0718)! - 정적 사이트의 오프라인 목록을 만들고 서비스 워커로 받아 쓰는 패키지를 추가합니다.
