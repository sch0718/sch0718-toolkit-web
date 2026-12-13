export type Wave =
  | 'sine'
  | 'triangle'
  | 'saw'
  | 'square'
  | 'pluck'
  | 'noise'
  | 'pink'
  | 'brown'
  | 'crunch'
  | 'modal'
  | 'metal';

export interface Layer {
  wave?: Wave;
  freq?: number;
  to?: number;
  at?: number;
  a?: number;
  h?: number;
  d?: number;
  sweep?: number;
  curve?: number;
  shape?: number;
  duty?: number;
  arp?: number[];
  arpRate?: number;
  loop?: boolean | number;
  vib?: [rate: number, depth: number];
  gain?: number;
  drive?: number;
  fm?: [ratio: number, depth: number, decay?: number];
  lp?: number;
  lpTo?: number;
  bp?: number;
  bpTo?: number;
  hp?: number;
  hpTo?: number;
  q?: number;
  kt?: number;
  modes?: number[];
  blend?: number;
  damp?: number;
  formant?: number[];
}

export interface Sound {
  layers: Layer[];
  vary?: number;
  varyF?: number;
  varyG?: number;
  echo?: [delay: number, feedback: number, mix: number];
  verb?: [size: number, mix: number];
  rate?: number;
  bits?: number;
  gain?: number;
  limit?: boolean | number;
  loop?: boolean | number;
}

export interface RenderOptions {
  sampleRate?: number;
  seed?: number;
}
