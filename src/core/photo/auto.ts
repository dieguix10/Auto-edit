import { NO_TONE } from './edit';
import type { PhotoStats, Tone } from './types';

const clamp = (n: number, low = 0, high = 1) => Math.max(low, Math.min(high, n));
const round = (n: number) => Math.round(n * 100) / 100;

/** Diafragmas que mueve cada extremo del control de exposición. */
export const STOPS = 3;

export function measure(rgba: ArrayLike<number>): PhotoStats {
  const histogram = new Array<number>(256).fill(0);
  const grey = [0, 0, 0];
  let [greys, chroma] = [0, 0];
  const n = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
    histogram[Math.round(r * 0.2126 + g * 0.7152 + b * 0.0722)]++;
    const [top, low] = [Math.max(r, g, b), Math.min(r, g, b)];
    chroma += (top - low) / 255;
    // Para saber si la luz tiñe la foto solo sirve lo que debería ser gris, y ni muy oscuro ni quemado.
    if (top > 40 && top < 245 && (top - low) / top < 0.22) {
      greys++;
      grey[0] += r / 255;
      grey[1] += g / 255;
      grey[2] += b / 255;
    }
  }
  return { histogram: histogram.map((v) => v / n), grey: grey.map((v) => v / Math.max(1, greys)) as PhotoStats['grey'], greyShare: greys / n, chroma: chroma / n };
}

/** Valor de pantalla por debajo del cual está esa parte de la imagen. */
export function percentile(histogram: number[], share: number): number {
  let sum = 0;
  for (let i = 0; i < histogram.length; i++) {
    sum += histogram[i];
    if (sum >= share) return i / (histogram.length - 1);
  }
  return 1;
}

/** Temperatura y matiz con los que ese color quedaría gris. Es la inversa de lo que hace el sombreador. */
export function neutralise([r, g, b]: [number, number, number]): Pick<Tone, 'temp' | 'tint'> {
  const light = (v: number) => Math.log2(Math.max(1e-4, clamp(v) ** 2.2));
  const temp = light(b) - light(r);
  return { temp: round(clamp(temp, -1, 1)), tint: round(clamp((light(g) - light(r) - WARM * temp) / TINT, -1, 1)) };
}

/** Lo que mueven los controles de color, en diafragmas: rojo y azul con la temperatura, verde con el matiz. */
export const WARM = 0.45;
export const COOL = 0.55;
export const TINT = 0.35;

/**
 * Ajuste automático: mide la foto y corrige lo que se sale de lo normal. Son reglas, no un modelo, y se
 * quedan cortas a propósito: una noche tiene que seguir siendo de noche.
 */
export function autoTone({ histogram, grey, greyShare, chroma }: PhotoStats): Tone {
  const at = (share: number) => percentile(histogram, share);
  const [black, low, middle, high, white] = [at(0.005), at(0.1), at(0.5), at(0.9), at(0.995)];
  const over = (v: number) => histogram.slice(Math.round(v * 255)).reduce((a, b) => a + b, 0);
  const under = (v: number) => histogram.slice(0, Math.round(v * 255)).reduce((a, b) => a + b, 0);

  // La luz media, a medio camino de lo habitual. Con mucho claro ya en la foto, menos.
  const wanted = Math.log2((0.45 / Math.max(0.04, middle)) ** 2.2);
  // Un traje oscuro baja la media sin que la foto esté oscura: manda también cuánto les falta a los claros.
  const room = Math.max(0.12, Math.log2((0.93 / Math.max(0.05, high)) ** 2.2));
  const stops = clamp(wanted * (wanted > 0 ? 0.42 : 0.35), -0.8, Math.min(1.1, room * 0.7)) * (wanted > 0 ? 1 - clamp(over(0.94) * 5, 0, 0.7) : 1);
  const lifted = clamp(high ** 2.2 * 2 ** stops) ** (1 / 2.2);
  const cast = neutralise(grey);
  const trust = clamp((greyShare - 0.12) / 0.35) * 0.55;
  const flat = clamp((0.5 - (high - low)) / 0.4);
  return {
    ...NO_TONE,
    exposure: round(stops / STOPS),
    contrast: round(0.06 + flat * 0.24),
    highlights: round(-clamp(over(0.9) * 2.6 + Math.max(0, lifted - 0.9) * 1.6, 0, 0.55)),
    shadows: round(clamp((under(0.16) - 0.12) * 0.9, 0, 0.45)),
    whites: round(clamp((0.95 - white) * 1.3, 0, 0.35)),
    blacks: round(-clamp((black - 0.02) * 2.4, 0, 0.4)),
    temp: round(clamp(cast.temp * trust, -0.22, 0.22)),
    tint: round(clamp(cast.tint * trust, -0.18, 0.18)),
    vibrance: round(clamp((0.32 - chroma) * 0.9, 0.04, 0.26)),
    clarity: 0.08,
  };
}

/**
 * Cuánto hay que girar para que las líneas casi horizontales o casi verticales queden rectas, en grados, o
 * null si no hay ninguna clara. Prueba ángulos y se queda con el que junta más bordes en las mismas filas.
 */
export function levelAngle(rgba: ArrayLike<number>, width: number, height: number): number | null {
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) light[i] = rgba[i * 4] * 0.2126 + rgba[i * 4 + 1] * 0.7152 + rgba[i * 4 + 2] * 0.0722;
  const edges: { along: number; across: number; force: number }[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const dx = light[i + 1] - light[i - 1] + (light[i + 1 - width] - light[i - 1 - width] + light[i + 1 + width] - light[i - 1 + width]) / 2;
      const dy = light[i + width] - light[i - width] + (light[i + width - 1] - light[i - width - 1] + light[i + width + 1] - light[i - width + 1]) / 2;
      const force = Math.hypot(dx, dy);
      if (force < 24) continue;
      // Hasta unos 17° de la horizontal o la vertical; más inclinado, será así a propósito.
      if (Math.abs(dy) > Math.abs(dx) * 3.2) edges.push({ along: x - width / 2, across: y - height / 2, force });
      else if (Math.abs(dx) > Math.abs(dy) * 3.2) edges.push({ along: -(y - height / 2), across: x - width / 2, force });
    }
  }
  if (edges.length < Math.max(width, height) * 0.5) return null;
  const strongest = edges.sort((a, b) => b.force - a.force).slice(0, 6000);
  const reach = Math.ceil(Math.hypot(width, height)) + 2;
  const score = (degrees: number) => {
    const a = (degrees * Math.PI) / 180;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const rows = new Float32Array(reach * 2);
    for (const { along, across, force } of strongest) rows[Math.round(across * cos - along * sin) + reach] += Math.min(force, 160);
    return rows.reduce((sum, v) => sum + v * v, 0);
  };
  const tries = Array.from({ length: 81 }, (_, i) => -10 + i * 0.25).map((angle) => ({ angle, score: score(angle) }));
  const top = tries.reduce((a, b) => (b.score > a.score ? b : a));
  const usual = tries.map((t) => t.score).sort((a, b) => a - b)[40];
  if (top.score < usual * 1.35 || Math.abs(top.angle) >= 10) return null;
  // Se afina alrededor del mejor.
  const fine = Array.from({ length: 41 }, (_, i) => top.angle - 0.5 + i * 0.025).map((angle) => ({ angle, score: score(angle) }));
  // Cerca del mejor hay varios empatados: vale el del medio.
  const peak = Math.max(...fine.map((t) => t.score)) * 0.985;
  const level = fine.filter((t) => t.score >= peak);
  const angle = -(level[0].angle + level[level.length - 1].angle) / 2;
  return Math.abs(angle) < 0.15 ? 0 : Math.round(angle * 10) / 10;
}
