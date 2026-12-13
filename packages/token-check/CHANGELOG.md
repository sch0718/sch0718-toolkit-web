# @sch0718/token-check

## 0.1.1

### Patch Changes

- [#57](https://github.com/sch0718/sch0718-toolkit-web/pull/57) [`c50748e`](https://github.com/sch0718/sch0718-toolkit-web/commit/c50748ee1bdeebed20c8e0a0599098a7c83b512e) Thanks [@sch0718](https://github.com/sch0718)! - 파일 첫머리 `@import …;` 뒤의 `:root`도 토큰 블록으로 읽습니다.

## 0.1.0

### Minor Changes

- [#34](https://github.com/sch0718/sch0718-toolkit-web/pull/34) [`4cb04ef`](https://github.com/sch0718/sch0718-toolkit-web/commit/4cb04ef66a22ef47ffa0a99d52f7193fe321599b) Thanks [@sch0718](https://github.com/sch0718)! - 첫 버전. `tokens.css` 세 블록 읽기·합치기·구성 검사(`readTokenBlocks`, `mergeTokenBlocks`, `blockProblems`, `tokenValue`)와 WCAG 대비 계산(`contrast`, `composite`, chroma.js 사용). repass·selah의 `test/contrast.ts`와 ui-svelte 시험의 대비 계산을 옮겼습니다.
