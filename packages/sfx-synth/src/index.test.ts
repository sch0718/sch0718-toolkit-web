import { expect, it } from 'vitest';
import { edit, isNeutral, NEUTRAL, render } from './index.js';
import { PRESETS } from './presets.js';

// belorn 원본 합성기의 seed 1 출력입니다.
it.each([
  [
    'click',
    2946,
    [
      '0.000000',
      '0.001454',
      '0.013271',
      '0.035702',
      '0.066310',
      '0.102139',
      '0.139617',
      '0.176037',
    ],
    '0.001832',
  ],
  [
    'plink',
    33545,
    [
      '0.000000',
      '0.002459',
      '0.006865',
      '0.011803',
      '0.019183',
      '0.029448',
      '0.040902',
      '0.051987',
    ],
    '0.000047',
  ],
  [
    'lootRare',
    69717,
    [
      '0.000000',
      '-0.000000',
      '-0.000001',
      '-0.000001',
      '-0.000002',
      '-0.000004',
      '-0.000005',
      '-0.000007',
    ],
    '0.000033',
  ],
] as const)('%s의 합성 결과를 보존한다', (id, length, first, sum) => {
  const samples = render(PRESETS.find((preset) => preset.id === id)!.sound, { seed: 1 });
  expect(samples.length).toBe(length);
  expect(Array.from(samples.slice(0, 8), (value) => value.toFixed(6))).toEqual(first);
  expect(samples.reduce((total, value) => total + value, 0).toFixed(6)).toBe(sum);
});

it('노브별로 해당하는 소리 값을 바꾼다', () => {
  const sound = { layers: [{ freq: 440, to: 880, lp: 1000, d: 0.5 }] };
  expect(isNeutral(NEUTRAL)).toBe(true);
  expect(isNeutral({ ...NEUTRAL, pitch: 12 })).toBe(false);
  expect(edit(sound, { ...NEUTRAL, pitch: 12 }).layers[0]).toMatchObject({ freq: 880, to: 1760 });
  expect(edit(sound, { ...NEUTRAL, length: 2 }).layers[0]?.d).toBe(1);
  expect(edit(sound, { ...NEUTRAL, tone: 1 }).layers[0]?.lp).toBe(4000);
  expect(edit(sound, { ...NEUTRAL, space: 0.2 })).toMatchObject({ verb: [0.5, 0.2], gain: 0.8 });
  expect(edit(sound, { ...NEUTRAL, crush: 4 })).toMatchObject({ bits: 4, gain: 0.8 });
  expect(PRESETS).toHaveLength(274);
});
