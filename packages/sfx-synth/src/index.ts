// 효과음 합성 엔진. plinkfx(https://github.com/maximilianfeix/plinkfx, 커밋 7e5f6a4, npm 0.3.0)의
// src/core/synth.ts와 gallery/edit.ts를 게임에 맞춰 옮긴 코드를 사용합니다.
//
// MIT License
//
// Copyright (c) 2026 Maximilian Feix
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

import type { Layer, RenderOptions, Sound } from './types.js';
export type { Layer, RenderOptions, Sound, Wave } from './types.js';

const TAU = Math.PI * 2;
// TR-808 심벌에 쓰이는 사각파 발진기 6개의 비정수 주파수 비율.
const METAL = [1, 1.483, 1.8, 2.546, 2.63, 3.897];

/** 같은 시드에서 [0, 1) 구간의 난수를 만드는 mulberry32입니다. */
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// PolyBLEP 잔차로 파형이 급변하는 지점의 앨리어싱을 줄입니다.
const blep = (t: number, dt: number) =>
  t < dt
    ? ((t /= dt), t + t - t * t - 1)
    : t > 1 - dt
      ? ((t = (t - 1) / dt), t * t + t + t + 1)
      : 0;

// Simper의 지연 없는 피드백 필터. 모드 0은 저역, 1은 대역, 2는 고역 통과.
const svf = (sr: number, q: number, mode: number) => {
  let s1 = 0,
    s2 = 0;
  const k = 1 / q;
  return (x: number, fc: number) => {
    const g = Math.tan((Math.PI * Math.min(Math.max(fc, 10), sr * 0.45)) / sr);
    const a1 = 1 / (1 + g * (g + k)),
      a2 = g * a1,
      v3 = x - s2,
      v1 = a1 * s1 + a2 * v3,
      v2 = s2 + a2 * s1 + g * a2 * v3;
    s1 = 2 * v1 - s1;
    s2 = 2 * v2 - s2;
    return mode ? (mode < 2 ? k * v1 : x - k * v1 - v2) : v2;
  };
};

const layer = (
  L: Layer,
  out: Float32Array,
  sr: number,
  pitch: number,
  stretch: number,
  noise: () => number,
  fv = 1,
  gv = 1,
) => {
  const wave = L.wave || 'sine',
    f0 = (L.freq || 440) * pitch,
    a = Math.max(L.a ?? 0.002, 0.001),
    h = L.h || 0,
    d = (L.d ?? 0.2) * stretch,
    len = a + h + d,
    sweep = L.sweep || len,
    curve = L.curve || 1,
    shape = L.shape || 2,
    duty = L.duty || 0.5,
    arpRate = L.arpRate || 0.06,
    gain = (L.gain ?? 1) * gv,
    drive = L.drive || 0,
    fm = L.fm,
    start = Math.round((L.at || 0) * sr),
    n = Math.min(Math.round(len * sr), out.length - start),
    q = L.q || 0.707,
    filters: [ReturnType<typeof svf>, number, number][] = [];
  // lp, bp, hp 순서에서 인덱스를 필터 모드로 씁니다.
  (['lp', 'bp', 'hp'] as const).forEach((k, m) => {
    const from = L[k];
    if (from) filters.push([svf(sr, q, m), from * fv, (L[`${k}To`] || from) * fv]);
  });
  let phase = 0,
    mod = 0,
    held = 0,
    b0 = 0,
    b1 = 0,
    b2 = 0,
    br = 0;
  // 나무·금속 막대의 진동을 기본으로 하며 모드는 최대 8개입니다.
  const ph = [...METAL, 0, 0].map(() => noise()),
    MR = (L.modes || [1, 2.756, 5.404, 8.933]).slice(0, 8),
    // 현의 진동은 Karplus–Strong 지연선, 모음 소리는 포먼트 대역 통과 필터로 만듭니다.
    ks = wave == 'pluck' ? new Float32Array(n + 1) : ph,
    fmt = (L.formant || []).map((F) => [svf(sr, 8, 1), F * fv] as const);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let f = f0;
    if (L.to) {
      let p = Math.min(t / sweep, 1);
      if (curve != 1) p = 1 - (1 - p) ** curve;
      f *= (L.to / (L.freq || 440)) ** p;
    }
    if (L.arp) {
      const k = Math.floor(t / arpRate);
      f *= 2 ** (L.arp[L.loop ? k % L.arp.length : Math.min(k, L.arp.length - 1)]! / 12);
    }
    if (L.vib) f *= 2 ** ((L.vib[1] * Math.sin(TAU * L.vib[0] * t)) / 12);
    const dt = f / sr;
    let p = phase;
    if (fm) {
      p += (fm[1] * Math.exp(-t / (fm[2] || 9)) * Math.sin(TAU * mod)) / TAU;
      mod = (mod + dt * fm[0]) % 1;
      p -= Math.floor(p);
    }
    let s;
    const w = noise() * 2 - 1;
    switch (wave) {
      case 'triangle':
        s = 1 - 4 * Math.abs(((p + 0.25) % 1) - 0.5);
        break;
      case 'saw':
        s = 2 * p - 1 - blep(p, dt);
        break;
      case 'square':
        s = (p < duty ? 1 : -1) + blep(p, dt) - blep((p + 1 - duty) % 1, dt);
        break;
      case 'pluck': {
        // 현을 튕기는 소리는 짧은 잡음에 한 주기의 감쇠 지연을 적용합니다.
        const k = i - sr / f,
          j = k | 0,
          fr = k - j;
        s =
          j < 1
            ? w
            : (L.blend ?? 0.5) *
              ((1 - fr) * (ks[j]! + ks[j - 1]!) + fr * (ks[j + 1]! + ks[j]!)) *
              (L.damp ?? 0.998);
        ks[i] = s;
        break;
      }
      case 'noise':
        s = w;
        break;
      case 'pink':
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        s = (b0 + b1 + b2 + w * 0.1848) * 0.25;
        break;
      case 'brown':
        br = (br + 0.02 * w) / 1.02;
        s = br * 3.5;
        break;
      case 'crunch':
        if (phase + dt >= 1 || !i) held = w;
        s = held;
        break;
      case 'modal':
        s = 0;
        for (let j = 0; j < MR.length; j++) {
          ph[j] = (ph[j]! + dt * MR[j]!) % 1;
          s += (Math.sin(TAU * ph[j]!) * Math.exp((-t * MR[j]! * 4) / d)) / (j + 1);
        }
        break;
      case 'metal':
        s = 0;
        for (let j = 0; j < 6; j++) {
          ph[j] = (ph[j]! + dt * METAL[j]!) % 1;
          // PolyBLEP로 대역을 제한해 사각파 고조파가 접혀 생기는 잡음을 줄입니다.
          s +=
            (ph[j]! < 0.5 ? 1 : -1) +
            blep(ph[j]!, dt * METAL[j]!) -
            blep((ph[j]! + 0.5) % 1, dt * METAL[j]!);
        }
        s /= 6;
        break;
      default:
        s = Math.sin(TAU * p);
    }
    phase = (phase + dt) % 1;
    const u = i / n;
    // 음높이에 맞춰 필터 주파수도 움직입니다.
    const kt = L.kt ? (f / f0) ** L.kt : 1;
    for (const [fn, from, to] of filters) s = fn(s, from * (to / from) ** u * kt);
    if (fmt.length) {
      let v = 0;
      for (const [fn, F] of fmt) v += fn(s, F * kt);
      s = v;
    }
    // shape가 양수면 (1-u)^shape, 음수면 시작이 빠르고 꼬리가 긴 지수 감쇠입니다.
    const e =
      t < a
        ? t / a
        : t < a + h
          ? 1
          : shape < 0
            ? (Math.exp((shape * (t - a - h)) / d) - Math.exp(shape)) / (1 - Math.exp(shape))
            : (1 - (t - a - h) / d) ** shape;
    s *= e;
    if (drive) s = Math.tanh(s * (1 + drive)) / Math.tanh(1 + drive);
    out[start + i]! += s * gain;
  }
};

/**
 * 설정과 시드가 같으면 Node와 브라우저에서 같은 모노 샘플을 만듭니다.
 * 기본 샘플링 주파수는 44100Hz입니다. 시드 0은 기준 소리이고 다른 정수는 변주를 만듭니다.
 */
export function render(sound: Sound, opts: RenderOptions = {}) {
  const sr = opts.sampleRate || 44100,
    seed = opts.seed || 0,
    r = rng(seed * 7919 + 17),
    pitch = seed ? 2 ** (((r() * 2 - 1) * (sound.vary ?? 0.4)) / 12) : 1,
    stretch = (L: Layer) => (seed && L.d ? 1 + (r() * 2 - 1) * 0.07 : 1),
    vf = sound.varyF ?? 0;
  const layers = sound.layers.map(
    (L) =>
      [
        L,
        stretch(L),
        seed ? pitch * 2 ** (((r() * 2 - 1) * vf) / 12) : 1,
        seed ? 10 ** (((r() * 2 - 1) * (sound.varyG ?? 0)) / 20) : 1,
      ] as const,
  );
  let end = 0;
  for (const [L, s] of layers)
    end = Math.max(
      end,
      (L.at || 0) + Math.max(L.a ?? 0.002, 0.001) + (L.h || 0) + (L.d ?? 0.2) * s,
    );
  const echo = sound.echo,
    verb = sound.verb;
  const tail =
    (echo ? Math.min(echo[0] * Math.ceil(Math.log(0.001) / Math.log(echo[1] || 0.01)), 1.5) : 0) +
    (verb ? 0.2 + verb[0] * 1.8 : 0);
  let x = new Float32Array(Math.ceil((end + tail) * sr) + 1);
  layers.forEach(([L, s, fv, gv], i) =>
    layer(L, x, sr, pitch, s, rng(seed * 1009 + i * 31 + 7), fv, gv),
  );

  if (sound.rate || sound.bits) {
    const hold = sound.rate ? sr / sound.rate : 1,
      q = sound.bits ? 2 ** (sound.bits - 1) : 0;
    let c = 0,
      v = 0;
    for (let i = 0; i < x.length; i++) {
      if (++c >= hold || !i) {
        c -= hold > 1 ? hold : c;
        v = x[i]!;
      }
      x[i] = q ? Math.round(v * q) / q : v;
    }
  }
  if (echo) {
    const D = Math.round(echo[0] * sr),
      w = new Float32Array(x.length);
    let lp = 0;
    for (let i = D; i < x.length; i++) {
      lp += 0.5 * (x[i - D]! + echo[1] * w[i - D]! - lp);
      w[i] = lp;
    }
    for (let i = 0; i < x.length; i++) x[i]! += w[i]! * echo[2];
  }
  if (verb) {
    // Freeverb 방식으로 감쇠 빗살 필터 4개를 병렬로, 전역 통과 필터 2개를 직렬로 적용합니다.
    const k = sr / 44100,
      fb = 0.7 + verb[0] * 0.28,
      wet = new Float32Array(x.length);
    for (const len of [1116, 1188, 1277, 1356]) {
      const L = Math.round(len * k),
        buf = new Float32Array(L);
      let j = 0,
        damp = 0;
      for (let i = 0; i < x.length; i++) {
        const y = buf[j]!;
        damp += 0.6 * (y - damp);
        buf[j] = x[i]! + damp * fb;
        wet[i]! += y / 4;
        j = (j + 1) % L;
      }
    }
    for (const len of [556, 441]) {
      const L = Math.round(len * k),
        buf = new Float32Array(L);
      let j = 0;
      for (let i = 0; i < x.length; i++) {
        const y = buf[j]!,
          v = wet[i]!;
        buf[j] = v + y * 0.5;
        wet[i] = y - v;
        j = (j + 1) % L;
      }
    }
    for (let i = 0; i < x.length; i++) x[i]! += wet[i]! * verb[1];
  }

  // 20Hz DC 차단과 출력 게인을 적용하고 무음 꼬리를 잘라 끝을 부드럽게 만듭니다.
  const R = 1 - (TAU * 20) / sr,
    g = sound.gain ?? 1;
  let px = 0,
    py = 0,
    last = 0;
  for (let i = 0; i < x.length; i++) {
    py = x[i]! - px + R * py;
    px = x[i]!;
    x[i] = py * g;
    if (Math.abs(x[i]!) > 3e-4) last = i;
  }
  if (sound.limit) {
    // 짧고 큰 소리가 잘리지 않도록 피크를 미리 제한합니다(어택 1.5ms, 릴리스 50ms, 상한 -1.5dBFS).
    const gl = new Float32Array(x.length),
      A = sr * 0.0015,
      Rl = sr * 0.05;
    for (let i = x.length; i--;)
      gl[i] = Math.min(
        0.84 / Math.max(Math.abs(x[i]!), 1e-9),
        1,
        i + 1 < x.length ? gl[i + 1]! + 1 / A : 1,
      );
    for (let i = 0; i < x.length; i++)
      x[i]! *= gl[i] = Math.min(gl[i]!, i ? gl[i - 1]! + 1 / Rl : 1);
  }
  if (sound.loop) {
    // 반복 구간 뒤 0.25초를 시작 부분과 섞어 끝과 처음을 자연스럽게 잇습니다.
    const X = Math.round(sr / 4),
      L = Math.round(end * sr) - 2 * X;
    for (let i = 0; i < X; i++) x[i] = x[i]! * (i / X) ** 0.75 + x[i + L]! * (1 - i / X) ** 0.75;
    return x.slice(0, L);
  }
  x = x.slice(0, last + 1);
  const fade = Math.min(Math.round(sr * 0.005), x.length);
  for (let i = 0; i < fade; i++) x[x.length - 1 - i]! *= i / fade;
  return x;
}

// ---- 다섯 노브(gallery/edit.ts) ----
// pitch: 반음 -12..12, length: 길이 배율 0.5..2, tone: 밝기 -1..1(필터 0.25..4배), space: 울림 0..0.6, crush: 비트 16(끔)..3
export const NEUTRAL = { pitch: 0, length: 1, tone: 0, space: 0, crush: 16 };
const NOISE = new Set(['noise', 'pink', 'brown']);
export type Knobs = typeof NEUTRAL;
const round = (x: number) => Number(x.toPrecision(4));

/** 노브 값을 반영한 새 소리 정의를 돌려줍니다. */
export function edit(s: Sound, k: Knobs): Sound {
  const p = 2 ** (k.pitch / 12),
    t = k.length,
    f = 4 ** k.tone;
  const layers = s.layers.map((L) => {
    const o = { ...L };
    if (!NOISE.has(L.wave || 'sine')) {
      o.freq = round((L.freq || 440) * p);
      if (L.to) o.to = round(L.to * p);
    }
    for (const key of ['at', 'a', 'h', 'd', 'sweep', 'arpRate'] as const)
      if (L[key] != null) o[key] = round(L[key] * t);
    if (L.d == null) o.d = round(0.2 * t);
    for (const key of ['lp', 'lpTo', 'bp', 'bpTo', 'hp', 'hpTo'] as const)
      if (L[key]) o[key] = round(Math.min(L[key] * f, 20000));
    if (L.vib) o.vib = [round(L.vib[0] / t), L.vib[1]];
    return o;
  });
  const out: Sound = { ...s, layers };
  if (s.echo) out.echo = [round(s.echo[0] * t), s.echo[1], s.echo[2]];
  if (k.space > 0)
    out.verb = [Math.max(s.verb?.[0] ?? 0.5, 0.5), round(Math.max(s.verb?.[1] ?? 0, k.space))];
  if (k.crush < 16) out.bits = k.crush;
  // 효과를 더하면 소리가 커지므로 출력 게인을 조금 낮춥니다.
  if (k.space > 0 || k.crush < 16) out.gain = round((s.gain ?? 1) * 0.8);
  return out;
}

export const isNeutral = (k: Knobs) =>
  (Object.keys(NEUTRAL) as (keyof Knobs)[]).every((key) => k[key] == NEUTRAL[key]);
