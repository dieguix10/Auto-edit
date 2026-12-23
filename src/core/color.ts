import type { ColorSettings, LookId } from './types';

/** Parámetros que entiende el sombreador. Los aspectos son combinaciones de ellos, no filtros opacos. */
export interface Grade {
  exposure: number;
  contrast: number;
  saturation: number;
  warmth: number;
  /** Levanta los negros, como una copia en película. */
  fade: number;
  shadows: [number, number, number];
  highlights: [number, number, number];
  vignette: number;
  grain: number;
}

const NEUTRAL: Grade = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0,
  shadows: [0, 0, 0],
  highlights: [0, 0, 0],
  vignette: 0,
  grain: 0,
};

export const LOOKS: Record<LookId, { name: string; grade: Grade }> = {
  natural: { name: 'Natural', grade: NEUTRAL },
  cinema: {
    name: 'Cine',
    grade: { ...NEUTRAL, contrast: 0.22, saturation: -0.04, shadows: [-0.05, 0.01, 0.06], highlights: [0.07, 0.02, -0.06], vignette: 0.25 },
  },
  night: {
    name: 'Noche',
    grade: { ...NEUTRAL, exposure: -0.12, contrast: 0.3, saturation: 0.06, shadows: [-0.04, 0, 0.09], highlights: [-0.03, 0.02, 0.07], vignette: 0.4 },
  },
  golden: {
    name: 'Dorado',
    grade: { ...NEUTRAL, exposure: 0.05, contrast: 0.08, saturation: 0.12, warmth: 0.38, highlights: [0.06, 0.02, -0.05], fade: 0.02 },
  },
  film: {
    name: 'Película',
    grade: { ...NEUTRAL, contrast: -0.06, saturation: -0.18, warmth: 0.1, fade: 0.1, shadows: [0, 0.02, 0.03], highlights: [0.05, 0.02, -0.03], grain: 0.4 },
  },
  chrome: {
    name: 'Cromo',
    grade: { ...NEUTRAL, contrast: 0.4, saturation: -0.55, shadows: [-0.01, 0, 0.04], highlights: [0, 0.01, 0.02], vignette: 0.15 },
  },
  neon: {
    name: 'Neón',
    grade: { ...NEUTRAL, contrast: 0.24, saturation: 0.4, shadows: [0.05, -0.04, 0.1], highlights: [-0.03, 0.01, 0.06] },
  },
  mono: { name: 'B y N', grade: { ...NEUTRAL, contrast: 0.28, saturation: -1, vignette: 0.2, grain: 0.2 } },
};

export const LOOK_ORDER: LookId[] = ['natural', 'cinema', 'night', 'golden', 'film', 'chrome', 'neon', 'mono'];

export const DEFAULT_COLOR: ColorSettings = {
  look: 'natural',
  amount: 1,
  exposure: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  vignette: 0,
  grain: 0,
  lut: null,
};

/** Suma el aspecto, a la intensidad pedida, y los ajustes finos del usuario. */
export function resolveGrade(color: ColorSettings): Grade {
  const look = LOOKS[color.look].grade;
  const k = color.amount;
  const three = (v: [number, number, number]): [number, number, number] => [v[0] * k, v[1] * k, v[2] * k];
  return {
    exposure: look.exposure * k + color.exposure,
    contrast: look.contrast * k + color.contrast * 0.6,
    saturation: Math.max(-1, look.saturation * k + color.saturation),
    warmth: look.warmth * k + color.warmth * 0.6,
    fade: look.fade * k,
    shadows: three(look.shadows),
    highlights: three(look.highlights),
    vignette: Math.min(1, look.vignette * k + color.vignette),
    grain: Math.min(1, look.grain * k + color.grain),
  };
}

export function isColorChanged(color: ColorSettings): boolean {
  const { look, exposure, contrast, saturation, warmth, vignette, grain, lut } = color;
  return look !== 'natural' || lut != null || [exposure, contrast, saturation, warmth, vignette, grain].some((v) => v !== 0);
}

export interface Lut {
  size: number;
  /** RGBA de 8 bits, con el rojo variando más deprisa, como en el archivo. */
  data: Uint8Array;
}

/** Lee un archivo .cube de tres dimensiones, el formato habitual de las LUT de vídeo. */
export function parseCube(text: string): Lut {
  let size = 0;
  let low = [0, 0, 0];
  let high = [1, 1, 1];
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('TITLE')) continue;
    if (line.startsWith('LUT_1D_SIZE')) throw new Error('Es una LUT de una dimensión. Hace falta una 3D.');
    const numbers = line.split(/\s+/).slice(/^[A-Z]/.test(line) ? 1 : 0).map(Number);
    if (line.startsWith('LUT_3D_SIZE')) size = numbers[0];
    else if (line.startsWith('DOMAIN_MIN')) low = numbers;
    else if (line.startsWith('DOMAIN_MAX')) high = numbers;
    else if (/^[-+.\d]/.test(line) && numbers.length === 3) values.push(...numbers);
  }
  if (!(size >= 2 && size <= 65)) throw new Error('El archivo no indica un tamaño de LUT válido.');
  if (values.length !== size ** 3 * 3 || values.some((v) => !Number.isFinite(v))) throw new Error('La LUT está incompleta.');
  if (low.some((v) => v !== 0) || high.some((v) => v !== 1)) throw new Error('Esta LUT usa un rango de entrada que AutoCut no admite.');
  const data = new Uint8Array(size ** 3 * 4);
  for (let i = 0; i < size ** 3; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(Math.max(0, Math.min(1, values[i * 3 + c])) * 255);
    data[i * 4 + 3] = 255;
  }
  return { size, data };
}
