import type { Lut } from './color';
import { isOpenLut, OPEN_LUTS } from './openLuts';
import type { ColorSettings, LogLutId, MediaItem } from './types';

/**
 * Apple Log: la curva con la que el iPhone guarda toda la escena, desde lo más oscuro hasta doce veces
 * el blanco, en una imagen gris y sin contraste. Las constantes son las del documento de Apple.
 */
const R0 = -0.05641088;
const RT = 0.01;
const C = 47.28711236;
const BETA = 0.00964052;
const GAMMA = 0.08550479;
const DELTA = 0.69336945;
const PT = C * (RT - R0) ** 2;

export const decodeLog = (p: number) => (p >= PT ? 2 ** ((p - DELTA) / GAMMA) - BETA : p >= 0 ? Math.sqrt(p / C) + R0 : R0);
export const encodeLog = (r: number) => (r >= RT ? GAMMA * Math.log2(r + BETA) + DELTA : r >= R0 ? C * (r - R0) ** 2 : 0);

export type Rgb = [number, number, number];

interface Recipe {
  /** Pasos de diafragma. */
  exposure: number;
  /** Pendiente de la curva alrededor del gris medio. */
  contrast: number;
  /** Luz a la que queda el gris medio, de 0 a 1, antes de la gamma de pantalla. */
  middle: number;
  saturation: number;
  /** Balance en luz lineal. */
  balance: Rgb;
  /** Color que se suma a las sombras y a las luces, ya en pantalla. */
  shadows: Rgb;
  highlights: Rgb;
  /** Hasta dónde se levanta el negro y dónde se queda el blanco. */
  black: number;
  white: number;
  /** Acerca los fríos al turquesa y los cálidos al naranja. */
  duo: number;
  /** Oscurece los colores intensos, como la película. */
  density: number;
}

const PLAIN: Recipe = {
  exposure: 0,
  contrast: 1.32,
  middle: 0.165,
  saturation: 1,
  balance: [1, 1, 1],
  shadows: [0, 0, 0],
  highlights: [0, 0, 0],
  black: 0,
  white: 1,
  duo: 0,
  density: 0,
};

export const LOG_LUTS: Record<LogLutId, { name: string; recipe: Recipe }> = {
  natural: { name: 'Natural', recipe: PLAIN },
  soft: { name: 'Suave', recipe: { ...PLAIN, contrast: 1.12, middle: 0.185, saturation: 0.94, black: 0.02 } },
  punch: { name: 'Intenso', recipe: { ...PLAIN, contrast: 1.6, middle: 0.16, saturation: 1.16 } },
  warm: {
    name: 'Cine cálido',
    recipe: { ...PLAIN, contrast: 1.42, saturation: 0.96, balance: [1.07, 1, 0.88], shadows: [-0.02, 0.006, 0.022], highlights: [0.03, 0.012, -0.04], black: 0.012, density: 0.18 },
  },
  teal: {
    name: 'Turquesa',
    recipe: { ...PLAIN, contrast: 1.46, saturation: 1.08, shadows: [-0.055, 0.008, 0.05], highlights: [0.045, 0.008, -0.045], duo: 0.45, density: 0.12 },
  },
  print: {
    name: 'Película',
    recipe: { ...PLAIN, contrast: 1.3, middle: 0.155, saturation: 0.86, balance: [1.03, 1, 0.94], shadows: [0.004, 0.018, 0.016], highlights: [0.026, 0.016, -0.03], black: 0.045, white: 0.965, density: 0.4 },
  },
  night: {
    name: 'Noche azul',
    recipe: { ...PLAIN, exposure: -0.55, contrast: 1.46, saturation: 0.86, balance: [0.86, 0.98, 1.2], shadows: [-0.03, 0, 0.045], highlights: [-0.015, 0.006, 0.03] },
  },
  golden: {
    name: 'Hora dorada',
    recipe: { ...PLAIN, exposure: 0.12, contrast: 1.26, saturation: 1.1, balance: [1.19, 0.985, 0.77], shadows: [0.016, 0, -0.006], highlights: [0.036, 0.002, -0.042], black: 0.01 },
  },
  mono: { name: 'Blanco y negro', recipe: { ...PLAIN, contrast: 1.5, saturation: 0, black: 0.008 } },
};

export const LOG_LUT_ORDER: LogLutId[] = ['natural', 'soft', 'punch', 'warm', 'teal', 'print', 'night', 'golden', 'mono'];

const luma = (c: Rgb) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
/** Gamma de pantalla: la misma del lienzo donde se dibuja. */
const toScreen = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** De los primarios de la cámara (Rec. 2020) a los de la pantalla (Rec. 709), en luz lineal. */
const toScreenPrimaries = ([r, g, b]: Rgb): Rgb => [
  1.660491 * r - 0.587641 * g - 0.07285 * b,
  -0.12455 * r + 1.1329 * g - 0.008349 * b,
  -0.018151 * r - 0.100579 * g + 1.11873 * b,
];

/** Al revés: de los de la pantalla a los de la cámara. */
const toCameraPrimaries = ([r, g, b]: Rgb): Rgb => [
  0.627404 * r + 0.329283 * g + 0.043313 * b,
  0.069097 * r + 0.91954 * g + 0.011362 * b,
  0.016391 * r + 0.088013 * g + 0.895595 * b,
];

/**
 * Lo que un navegador puede haber hecho con los colores antes de entregarlos, tomando la imagen Log por
 * una normal. La posición en la lista es lo que se guarda en cada archivo: no cambiar el orden.
 * Con primarios: 1 a 4. Solo la curva: 5 a 7.
 */
export const LOG_CASTS = [
  'intacto',
  'primarios y sRGB',
  'primarios y Rec. 709',
  'primarios y gamma 1,96',
  'primarios y gamma 2,4',
  'curva Rec. 709',
  'curva gamma 1,96',
  'curva gamma 2,4',
] as const;

const fromScreen = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const CURVES: ((v: number) => number)[] = [
  toScreen,
  (v) => (v < 0.018 ? v * 4.5 : 1.099 * v ** 0.45 - 0.099),
  (v) => v ** (1 / 1.96),
  (v) => v ** (1 / 2.4),
];

/** Deshace esa conversión y devuelve el color tal como lo grabó la cámara. */
export function uncast(rgb: Rgb, cast: number): Rgb {
  if (cast <= 0 || cast >= LOG_CASTS.length) return rgb;
  const light = rgb.map(fromScreen) as Rgb;
  const camera = cast <= 4 ? toCameraPrimaries(light) : light;
  const curve = CURVES[cast <= 4 ? cast - 1 : cast - 4];
  return camera.map((v) => curve(Math.max(0, v))) as Rgb;
}

/** Trae los colores que la pantalla no puede enseñar hacia los que sí, sin cortes bruscos. */
function fitGamut(c: Rgb): Rgb {
  const top = Math.max(c[0], c[1], c[2]);
  if (top <= 0) return [0, 0, 0];
  return c.map((v) => {
    const away = (top - v) / top;
    if (away <= 0.8) return v;
    const past = (away - 0.8) / 0.2;
    return top * (1 - (0.8 + 0.2 * (past / (1 + past ** 1.6) ** (1 / 1.6))));
  }) as Rgb;
}

const PEAK = decodeLog(1);
const SHOULDER = 0.96;

/** Curva de película: fija el gris medio, manda el máximo de la cámara al blanco y redondea las luces. */
function filmCurve(contrast: number, middle: number, peak: number): (x: number) => number {
  const top = peak ** contrast;
  const mid = 0.18 ** contrast;
  const span = (top ** SHOULDER - mid ** SHOULDER) * middle;
  const b = (top * middle - mid) / span;
  const c = (top ** SHOULDER * mid - top * mid ** SHOULDER * middle) / span;
  return (x) => {
    const z = Math.max(0, x) ** contrast;
    return z / (z ** SHOULDER * b + c);
  };
}

/**
 * Lo contrario de revelar: de una imagen normal a la imagen Log que la habría dado con la curva «Natural».
 * Así una LUT pensada para Log se puede aplicar a una foto corriente sin contar dos veces el contraste.
 */
export function screenToLog(): (screen: Rgb) => Rgb {
  const curve = filmCurve(PLAIN.contrast, PLAIN.middle, PEAK);
  const back = (light: number) => {
    let [low, high] = [0, PEAK];
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      if (curve(mid) < light) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  };
  const known = new Map<number, number>();
  const scene = (v: number) => {
    let found = known.get(v);
    if (found == null) known.set(v, (found = back(fromScreen(clamp(v)))));
    return found;
  };
  return (screen) => toCameraPrimaries(screen.map(scene) as Rgb).map((v) => clamp(encodeLog(Math.max(0, v)))) as Rgb;
}

/** De Apple Log a la luz de la escena, con los primarios de la pantalla. */
const toScene = (log: Rgb): Rgb => toScreenPrimaries(log.map(decodeLog) as Rgb);

/** Revela la luz de la escena con una receta: el resultado ya está listo para la pantalla. */
function revealer(recipe: Recipe): (scene: Rgb) => Rgb {
  const gain = 2 ** recipe.exposure;
  const curve = filmCurve(recipe.contrast, recipe.middle, PEAK * gain);
  return (scene) => {
    const lit = fitGamut(scene.map((v, i) => v * gain * recipe.balance[i]) as Rgb);
    // Canal a canal, las luces pierden color como en la película; por luminancia lo conservan. Un punto medio.
    const y = luma(lit);
    const keep = y > 1e-5 ? curve(y) / y : 0;
    let c = lit.map((v) => toScreen(clamp(curve(v) * 0.72 + v * keep * 0.28))) as Rgb;
    if (recipe.duo > 0) {
      const cool = (c[1] + c[2]) / 2;
      c = [c[0], c[1] + (cool - c[1]) * recipe.duo * 0.55, c[2] + (cool - c[2]) * recipe.duo];
    }
    const before = luma(c);
    c = c.map((v) => before + (v - before) * recipe.saturation) as Rgb;
    if (recipe.density > 0) {
      const vivid = clamp(Math.max(...c) - Math.min(...c));
      c = c.map((v) => v * (1 - recipe.density * vivid * 0.5)) as Rgb;
    }
    const l = clamp(luma(c));
    return c.map((v, i) => {
      const toned = v + recipe.shadows[i] * (1 - l) ** 2 * Math.min(1, l * 6) + recipe.highlights[i] * l * (1 - l ** 4);
      return clamp(recipe.black + clamp(toned) * (recipe.white - recipe.black));
    }) as Rgb;
  };
}

/** Convierte un color grabado en Apple Log en uno listo para la pantalla. */
export function developer(recipe: Recipe): (log: Rgb) => Rgb {
  const reveal = revealer(recipe);
  return (log) => reveal(toScene(log));
}

/** Puntos por lado: los que usan las LUT de cámara habituales. */
const SIZE = 33;

const scenes = new Map<number, Float32Array>();

/** Luz de la escena en cada punto de la tabla, según cómo entrega los colores el navegador. */
function sceneGrid(cast: number): Float32Array {
  let grid = scenes.get(cast);
  if (!grid) {
    grid = new Float32Array(SIZE ** 3 * 3);
    const step = 1 / (SIZE - 1);
    let at = 0;
    for (let b = 0; b < SIZE; b++) {
      for (let g = 0; g < SIZE; g++) {
        for (let r = 0; r < SIZE; r++) {
          grid.set(toScene(uncast([r * step, g * step, b * step], cast)), at);
          at += 3;
        }
      }
    }
    scenes.set(cast, grid);
  }
  return grid;
}

const NEUTRAL: Rgb = [1, 1, 1];
const tables = new Map<string, Lut>();
/** Al arrastrar un control pasan muchas: se guardan las últimas. */
const KEEP = 24;

/**
 * Tabla lista para la tarjeta gráfica. Lleva dentro todo lo que hay que hacer con la imagen Log: deshacer lo
 * que tocó el navegador (`cast`), exponer (`gain`) y revelar. Con menos fuerza se acerca a «Natural», nunca al gris.
 */
export function logTable(id: LogLutId, amount = 1, { cast = 0, gain = NEUTRAL }: { cast?: number; gain?: Rgb } = {}): Lut {
  const strength = id === 'natural' ? 1 : Math.round(clamp(amount) * 100) / 100;
  const key = `${id}:${strength}:${cast}:${gain.map((g) => g.toFixed(3)).join()}`;
  let table = tables.get(key);
  if (!table) {
    if (strength < 1) {
      const from = logTable('natural', 1, { cast, gain }).data;
      table = { size: SIZE, data: logTable(id, 1, { cast, gain }).data.map((v, i) => Math.round(from[i] + (v - from[i]) * strength)) };
    } else {
      const reveal = revealer(LOG_LUTS[id].recipe);
      const grid = sceneGrid(cast);
      const data = new Uint8Array(SIZE ** 3 * 4);
      for (let i = 0, at = 0; i < grid.length; i += 3) {
        const c = reveal([grid[i] * gain[0], grid[i + 1] * gain[1], grid[i + 2] * gain[2]]);
        data[at++] = Math.round(c[0] * 255);
        data[at++] = Math.round(c[1] * 255);
        data[at++] = Math.round(c[2] * 255);
        data[at++] = 255;
      }
      table = { size: SIZE, data };
    }
  }
  // Vuelve al final de la lista: la primera es siempre la que lleva más tiempo sin usarse.
  tables.delete(key);
  tables.set(key, table);
  if (tables.size > KEEP) tables.delete(tables.keys().next().value!);
  return table;
}

/** Color de una LUT en cualquier punto, entre los ocho más cercanos que trae. */
export function look({ size, data }: Lut, rgb: Rgb): Rgb {
  const at = rgb.map((v) => clamp(v) * (size - 1));
  const low = at.map((v) => Math.min(size - 2, Math.floor(v)));
  const part = at.map((v, i) => v - low[i]);
  const out: Rgb = [0, 0, 0];
  for (let corner = 0; corner < 8; corner++) {
    const [r, g, b] = [corner & 1, (corner >> 1) & 1, corner >> 2];
    const weight = (r ? part[0] : 1 - part[0]) * (g ? part[1] : 1 - part[1]) * (b ? part[2] : 1 - part[2]);
    const i = ((low[2] + b) * size * size + (low[1] + g) * size + low[0] + r) * 4;
    for (let c = 0; c < 3; c++) out[c] += data[i + c] * weight;
  }
  return out;
}

const owned = new WeakMap<Lut, Map<string, Lut>>();

/**
 * La misma tabla para una LUT que viene de un archivo: del usuario o de la comunidad. Recibe la imagen gris tal como la grabó la cámara;
 * la exposición se cambia sobre la luz y se vuelve a Log antes de consultarla.
 */
export function ownTable(own: Lut, amount = 1, { cast = 0, gain = NEUTRAL }: { cast?: number; gain?: Rgb } = {}): Lut {
  const strength = Math.round(clamp(amount) * 100) / 100;
  const key = `${strength}:${cast}:${gain.map((g) => g.toFixed(3)).join()}`;
  const made = owned.get(own) ?? new Map<string, Lut>();
  owned.set(own, made);
  let table = made.get(key);
  if (!table) {
    const from = strength < 1 ? logTable('natural', 1, { cast, gain }).data : null;
    const lit = gain.some((g) => g !== 1);
    const data = new Uint8Array(SIZE ** 3 * 4);
    const step = 1 / (SIZE - 1);
    let at = 0;
    for (let b = 0; b < SIZE; b++) {
      for (let g = 0; g < SIZE; g++) {
        for (let r = 0; r < SIZE; r++) {
          let log = uncast([r * step, g * step, b * step], cast);
          if (lit) log = log.map((v, i) => encodeLog(decodeLog(v) * gain[i])) as Rgb;
          for (const v of look(own, log)) {
            data[at] = Math.round(from ? from[at] + (v - from[at]) * strength : v);
            at++;
          }
          data[at++] = 255;
        }
      }
    }
    table = { size: SIZE, data };
    made.set(key, table);
    if (made.size > KEEP) made.delete(made.keys().next().value!);
  }
  return table;
}

/** Lo que necesita el compositor: una tabla por cada `logMark` que aparece en el montaje. */
export function logStage(
  color: Pick<ColorSettings, 'log' | 'exposure' | 'warmth'>,
  marks: Iterable<number>,
  /** La LUT de `logRef`, ya leída. Si falta su archivo se usa «Natural», que al menos no deja la imagen gris. */
  file: Lut | null = null,
): LogStage | null {
  if (!color.log) return null;
  const { id, amount } = color.log;
  const { gain, exposure, warmth } = logGain(color);
  const tableFor = (cast: number) => (id !== 'own' && !isOpenLut(id) ? logTable(id, amount, { cast, gain }) : file ? ownTable(file, amount, { cast, gain }) : logTable('natural', 1, { cast, gain }));
  const tables = Object.fromEntries([...new Set(marks)].filter((m) => m > 0).map((m) => [m, tableFor(m - 1)]));
  return Object.keys(tables).length > 0 ? { tables, exposure, warmth } : null;
}

const natural = developer(PLAIN);
/** Color aproximado que tendrá en pantalla un color medido sobre la imagen gris. */
export const seen = (rgb: Rgb, cast = 0): Rgb => natural(uncast(rgb, cast));

/** Cómo se le indica al compositor que una imagen está en Log: 0 no, 1 intacta, y a partir de ahí lo que hay que deshacer. */
export const logMark = (item: Pick<MediaItem, 'logCast'>): number => 1 + (item.logCast ?? 0);

/**
 * Conversión de Apple Log de un montaje. La exposición y la temperatura del usuario ya van en las tablas, sobre
 * la luz de la escena; `exposure` y `warmth` dicen qué parte es, para que el compositor no la cuente dos veces.
 */
export interface LogStage {
  tables: Record<number, Lut>;
  exposure: number;
  warmth: number;
}

/** Exposición y temperatura del usuario como ganancia sobre la luz de la escena: hasta dos pasos y medio. */
export function logGain({ exposure, warmth }: Pick<ColorSettings, 'exposure' | 'warmth'>): { gain: Rgb; exposure: number; warmth: number } {
  const light = 2 ** (exposure * 2.5);
  return { gain: [light * 2 ** (warmth * 0.35), light, light * 2 ** (warmth * -0.45)], exposure, warmth: warmth * 0.6 };
}

/**
 * Lo que un archivo dice de su color. Apple Log no tiene número propio en el formato: se guarda como
 * color amplio (Rec. 2020) con la curva sin declarar. El HDR normal del iPhone sí declara la suya.
 */
export function isAppleLog(space: { primaries?: string | null; transfer?: string | null } | null | undefined): boolean {
  return space?.primaries === 'bt2020' && space.transfer == null;
}

export const logName = ({ id, own }: NonNullable<ColorSettings['log']>): string =>
  id === 'own' ? (own?.name ?? LOG_LUTS.natural.name) : isOpenLut(id) ? OPEN_LUTS[id].name : LOG_LUTS[id].name;

const OPEN = 'open:';
/** Archivo del que sale una LUT de Log, o null si la calcula la app. */
export const logRef = (log: ColorSettings['log']): string | null => (!log ? null : log.id === 'own' ? (log.own?.ref ?? null) : isOpenLut(log.id) ? OPEN + log.id : null);
/** Al revés: cuál de la comunidad es, o null si es un archivo del usuario. */
export const openRef = (ref: string) => {
  const id = ref.startsWith(OPEN) ? ref.slice(OPEN.length) : '';
  return isOpenLut(id) ? id : null;
};

/** Archivos a los que se aplica la LUT: los marcados como Log y, si no hay ninguno marcado, todos los vídeos. */
export function logMedia(media: MediaItem[]): Set<string> {
  const videos = media.filter((m) => m.kind === 'video');
  const marked = videos.filter((m) => m.log === true);
  return new Set((marked.length > 0 ? marked : videos.filter((m) => m.log !== false)).map((m) => m.id));
}

/** LUT de Log que lleva un archivo en el montaje, o null si no le toca. */
export const lutOf = (item: MediaItem | undefined, media: MediaItem[], { log }: ColorSettings): ColorSettings['log'] =>
  log && item && logMedia(media).has(item.id) ? log : null;

/** Cambia un archivo y deja escrito lo de los demás, para que no cambien con él. */
export function setLogMedia(media: MediaItem[], id: string, on: boolean): MediaItem[] {
  const now = logMedia(media);
  return media.map((m) => (m.kind === 'video' ? { ...m, log: m.id === id ? on : now.has(m.id) } : m));
}
