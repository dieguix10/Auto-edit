import type { Matrix } from './geometry';

export type Triple = [number, number, number];

const apply = (m: Matrix, [x, y, z]: Triple): Triple => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
const times = (a: Matrix, b: Matrix): Matrix => {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]);
  return out as Matrix;
};

const SRGB_TO_LMS: Matrix = [0.4122214708, 0.5363325363, 0.0514459929, 0.2119034982, 0.6806995451, 0.1073969566, 0.0883024619, 0.2817188376, 0.6299787005];
const LMS_TO_SRGB: Matrix = [4.0767416621, -3.3077115913, 0.2309699292, -1.2684380046, 2.6097574011, -0.3413193965, -0.0041960863, -0.7034186147, 1.7076147010];
export const P3_TO_SRGB: Matrix = [1.2249401763, -0.2249401763, 0, -0.0420569547, 1.0420569547, 0, -0.0196375546, -0.0786360456, 1.0982736001];
export const SRGB_TO_P3: Matrix = [0.8224619687, 0.1775380313, 0, 0.0331941989, 0.9668058011, 0, 0.0170826307, 0.0723974407, 0.9105199286];
export const SAME: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Conversión a Oklab desde los colores del lienzo: los de siempre (sRGB) o los amplios del iPhone (Display P3). */
export const toLms = (wide: boolean): Matrix => (wide ? times(SRGB_TO_LMS, P3_TO_SRGB) : SRGB_TO_LMS);
export const fromLms = (wide: boolean): Matrix => (wide ? times(SRGB_TO_P3, LMS_TO_SRGB) : LMS_TO_SRGB);

export const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** Oklab de un color de pantalla (0 a 1). */
export function oklab(rgb: Triple, wide = false): Triple {
  const [l, m, s] = apply(toLms(wide), rgb.map(linear) as Triple).map(Math.cbrt);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Ángulo de tono en grados, de 0 a 360. */
export const hueOf = ([, a, b]: Triple) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;

/** Color de pantalla de un tono, para dibujar controles. */
export function hueColor(angle: number, chroma = 0.13, light = 0.72): string {
  const a = (angle * Math.PI) / 180;
  const [x, y] = [Math.cos(a) * chroma, Math.sin(a) * chroma];
  const lms = [light + 0.3963377774 * x + 0.2158037573 * y, light - 0.1055613458 * x - 0.0638541728 * y, light - 0.0894841775 * x - 1.291485548 * y].map((v) => v ** 3) as Triple;
  const rgb = apply(LMS_TO_SRGB, lms).map((v) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))));
  return `rgb(${rgb.join(', ')})`;
}
