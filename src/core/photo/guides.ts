/**
 * Lo que hace falta saber del entorno de cada punto para abrir sombras, dar claridad o quitar bruma sin dejar
 * halos. Se calcula una vez con la foto en pequeño y vale igual para la pantalla y para exportar: el filtro
 * guiado (He, Sun y Tang) no guarda una imagen borrosa, sino la recta que relaciona cada punto con su entorno,
 * y esa recta se puede aplicar después a la foto grande.
 */
export interface Guides {
  width: number;
  height: number;
  /** Por punto: pendiente y altura del entorno amplio, y del cercano. */
  tone: Float32Array;
  /** Por punto: pendiente y altura del velo de bruma. */
  haze: Float32Array;
  /** Color de la bruma, en valores de pantalla. */
  air: [number, number, number];
}

/** Media en un cuadrado de lado 2r + 1, en tiempo constante por punto. */
export function boxMean(src: Float32Array, width: number, height: number, r: number): Float32Array {
  const pass = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let x = 0; x < Math.min(r, width); x++) sum += src[row + x];
    for (let x = 0; x < width; x++) {
      if (x + r < width) sum += src[row + x + r];
      if (x - r - 1 >= 0) sum -= src[row + x - r - 1];
      pass[row + x] = sum / (Math.min(width - 1, x + r) - Math.max(0, x - r) + 1);
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let y = 0; y < Math.min(r, height); y++) sum += pass[y * width + x];
    for (let y = 0; y < height; y++) {
      if (y + r < height) sum += pass[(y + r) * width + x];
      if (y - r - 1 >= 0) sum -= pass[(y - r - 1) * width + x];
      out[y * width + x] = sum / (Math.min(height - 1, y + r) - Math.max(0, y - r) + 1);
    }
  }
  return out;
}

/** Rectas (pendiente, altura) que aproximan `input` a partir de `guide` en cada entorno. */
export function guidedLines(guide: Float32Array, input: Float32Array, width: number, height: number, r: number, eps: number): [Float32Array, Float32Array] {
  const times = (a: Float32Array, b: Float32Array) => a.map((v, i) => v * b[i]);
  const mean = (a: Float32Array) => boxMean(a, width, height, r);
  const meanGuide = mean(guide);
  const meanInput = mean(input);
  const square = mean(times(guide, guide));
  const cross = mean(times(guide, input));
  const slope = new Float32Array(guide.length);
  const rise = new Float32Array(guide.length);
  for (let i = 0; i < guide.length; i++) {
    const spread = square[i] - meanGuide[i] ** 2;
    slope[i] = (cross[i] - meanGuide[i] * meanInput[i]) / (spread + eps);
    rise[i] = meanInput[i] - slope[i] * meanGuide[i];
  }
  return [mean(slope), mean(rise)];
}

const luma = (d: ArrayLike<number>, i: number) => (d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722) / 255;

/** Lado mayor con el que conviene llamar a `makeGuides`. */
export const GUIDE_SIZE = 384;

export function makeGuides(rgba: ArrayLike<number>, width: number, height: number): Guides {
  const n = width * height;
  const light = new Float32Array(n);
  const dark = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    light[i] = luma(rgba, i * 4);
    dark[i] = Math.min(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) / 255;
  }
  const long = Math.max(width, height);
  const wide = guidedLines(light, light, width, height, Math.max(2, Math.round(long * 0.055)), 0.012);
  const close = guidedLines(light, light, width, height, Math.max(1, Math.round(long * 0.008)), 0.0025);
  const tone = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) tone.set([wide[0][i], wide[1][i], close[0][i], close[1][i]], i * 4);

  // En una zona sin bruma siempre hay algo oscuro cerca; donde no lo hay, lo que se ve es el aire.
  const near = darkest(darkest(dark, width, height, Math.max(1, Math.round(long * 0.018)), true), width, height, Math.max(1, Math.round(long * 0.018)), false);
  const [slope, rise] = guidedLines(light, near, width, height, Math.max(2, Math.round(long * 0.05)), 0.004);
  const haze = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) haze.set([slope[i], rise[i], 0, 1], i * 4);

  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => near[b] - near[a]);
  const top = order.slice(0, Math.max(8, Math.round(n * 0.004)));
  const air = [0, 1, 2].map((c) => Math.max(0.55, top.reduce((sum, i) => sum + rgba[i * 4 + c], 0) / top.length / 255)) as Guides['air'];
  return { width, height, tone, haze, air };
}

/** Mínimo en una fila o en una columna. */
function darkest(src: Float32Array, width: number, height: number, r: number, across: boolean): Float32Array {
  const out = new Float32Array(src.length);
  const [step, length] = across ? [1, width] : [width, height];
  for (let i = 0; i < src.length; i++) {
    const at = across ? i % width : Math.floor(i / width);
    let low = src[i];
    for (let k = Math.max(-r, -at); k <= Math.min(r, length - 1 - at); k++) low = Math.min(low, src[i + k * step]);
    out[i] = low;
  }
  return out;
}

/**
 * Ajusta el borde de una selección tosca al de la foto. `mask` va de 0 a 1 y mide lo mismo que `light`.
 */
export function refineMask(mask: Float32Array, light: Float32Array, width: number, height: number): Float32Array {
  const long = Math.max(width, height);
  const [slope, rise] = guidedLines(light, mask, width, height, Math.max(2, Math.round(long * 0.012)), 0.0008);
  // El filtro deja un velo lejos del borde; se devuelve cada lado a su sitio.
  return mask.map((_, i) => {
    const t = Math.max(0, Math.min(1, (slope[i] * light[i] + rise[i] - 0.12) / 0.76));
    return t * t * (3 - 2 * t);
  });
}
