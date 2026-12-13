// dist/sw.js에서 export만 떼어 importScripts로 읽는 클래식 워커 파일을 만듭니다.
import { readFileSync, writeFileSync } from 'node:fs';

const code = readFileSync('dist/sw.js', 'utf8').replace(/^export /gm, '');
if (/^\s*(import|export)\b/m.test(code))
  throw new Error('sw.js에 import/export가 남아 클래식 워커를 만들 수 없습니다.');
writeFileSync('dist/sw-classic.js', code);
