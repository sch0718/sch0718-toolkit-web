# @sch0718/sfx-synth

소리 정의를 모노 샘플로 합성합니다. 저장한 소리와 시드로 같은 출력을 다시 만들 수 있습니다.

```ts
import { edit, NEUTRAL, render } from '@sch0718/sfx-synth';
import { CATS, PRESETS } from '@sch0718/sfx-synth/presets';

const sound = { layers: [{ freq: 440, d: 0.12 }] };
const samples = render(edit(sound, { ...NEUTRAL, pitch: 3 }), { seed: 1 });
```

번들러 없이 쓰는 게임은 합성 엔진 `dist/index.js`를 `site/lib/`에 복사해서 씁니다. 큰 프리셋 모음 `dist/presets.js`는 관리자용 `editor/`에 둡니다.

[plinkfx](https://github.com/maximilianfeix/plinkfx)의 커밋 `7e5f6a4`(`plinkfx@0.3.0`)에서 합성 엔진과 편집 노브를 옮겼습니다. 코드는 MIT, 소리 정의는 CC0 1.0입니다. [외부 저작물 안내](THIRD_PARTY_NOTICES.md)에 저작권과 라이선스를 실었습니다.

두 게임은 빌드할 때 JavaScript 파일을 복사하고 브라우저에서 상대 경로로 읽습니다. plinkfx를 의존성에 넣으면 브라우저가 해석할 수 없는 패키지 이름이 import에 남습니다. 다섯 노브를 적용하는 `edit`도 npm 배포본에 없습니다. 이 버전의 계산을 유지해 이미 저장한 효과음이 같은 소리를 내도록 합니다.
