import type { Curve, Point } from './types';

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Curva suave que pasa por los puntos sin pasarse de ellos (Fritsch–Carlson): entre dos puntos nunca hace ondas. */
export function curveAt(points: Curve): (x: number) => number {
  const n = points.length;
  if (n === 0) return clamp;
  if (n === 1) return () => clamp(points[0][1]);
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) slope.push((points[i + 1][1] - points[i][1]) / Math.max(1e-6, points[i + 1][0] - points[i][0]));
  const m = [slope[0], ...slope.slice(1).map((s, i) => (slope[i] * s <= 0 ? 0 : (slope[i] + s) / 2)), slope[n - 2]];
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const [a, b] = [m[i] / slope[i], m[i + 1] / slope[i]];
    const size = Math.hypot(a, b);
    if (size > 3) {
      m[i] = (3 * a * slope[i]) / size;
      m[i + 1] = (3 * b * slope[i]) / size;
    }
  }
  return (x) => {
    if (x <= points[0][0]) return clamp(points[0][1]);
    if (x >= points[n - 1][0]) return clamp(points[n - 1][1]);
    let i = 0;
    while (x > points[i + 1][0]) i++;
    const h = Math.max(1e-6, points[i + 1][0] - points[i][0]);
    const t = (x - points[i][0]) / h;
    const [t2, t3] = [t * t, t * t * t];
    return clamp((2 * t3 - 3 * t2 + 1) * points[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * points[i + 1][1] + (t3 - t2) * h * m[i + 1]);
  };
}

export const CURVE_SIZE = 256;

/** Las cuatro curvas juntas para la tarjeta gráfica: rojo, verde, azul y la común, en ese orden. */
export function curveTable({ rgb, r, g, b }: Record<'rgb' | 'r' | 'g' | 'b', Curve>): Float32Array {
  const lines = [r, g, b, rgb].map(curveAt);
  const out = new Float32Array(CURVE_SIZE * 4);
  for (let i = 0; i < CURVE_SIZE; i++) for (let c = 0; c < 4; c++) out[i * 4 + c] = lines[c](i / (CURVE_SIZE - 1));
  return out;
}

export const isLine = (curve: Curve) => curve.every(([x, y]) => Math.abs(x - y) < 1e-4);

/** Separación mínima entre dos puntos: más cerca sería un escalón. */
const GAP = 0.03;

/** Añade un punto, o devuelve el que ya había ahí. */
export function addPoint(curve: Curve, [x, y]: Point): { curve: Curve; index: number } {
  const near = curve.findIndex((p) => Math.abs(p[0] - x) < GAP);
  if (near >= 0) return { curve, index: near };
  if (curve.length >= 12) return { curve, index: -1 };
  const index = curve.findIndex((p) => p[0] > x);
  const at = index < 0 ? curve.length : index;
  return { curve: [...curve.slice(0, at), [clamp(x), clamp(y)], ...curve.slice(at)], index: at };
}

/** Mueve un punto sin que adelante a sus vecinos. */
export function movePoint(curve: Curve, index: number, [x, y]: Point): Curve {
  const low = index > 0 ? curve[index - 1][0] + GAP : 0;
  const high = index < curve.length - 1 ? curve[index + 1][0] - GAP : 1;
  return curve.map((p, i) => (i === index ? [Math.max(low, Math.min(high, x)), clamp(y)] : p));
}

/** Los extremos no se quitan: son el negro y el blanco. */
export const removePoint = (curve: Curve, index: number): Curve => (index <= 0 || index >= curve.length - 1 ? curve : curve.filter((_, i) => i !== index));
