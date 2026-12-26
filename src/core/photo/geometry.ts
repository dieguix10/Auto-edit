import type { Crop, Point } from './types';

/** Matriz de 3 × 3 por filas. */
export type Matrix = [number, number, number, number, number, number, number, number, number];

export interface Size {
  width: number;
  height: number;
}

const multiply = (a: Matrix, b: Matrix): Matrix => {
  const out = [] as number[];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]);
  return out as Matrix;
};

export function invert(m: Matrix): Matrix {
  const [a, b, c, d, e, f, g, h, i] = m;
  const [A, B, C] = [e * i - f * h, f * g - d * i, d * h - e * g];
  const det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det) as Matrix;
}

export function project(m: Matrix, [x, y]: Point): Point {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
}

/** Tamaño de la foto después de los cuartos de vuelta. */
export const turnedSize = ({ width, height }: Size, turns: number): Size => (turns % 2 ? { width: height, height: width } : { width, height });

/** Tamaño del resultado, en puntos de la foto original. */
export function croppedSize(size: Size, crop: Crop): Size {
  const t = turnedSize(size, crop.turns);
  return { width: Math.max(1, Math.round(crop.w * t.width)), height: Math.max(1, Math.round(crop.h * t.height)) };
}

/** Cuánto se inclina la imagen con la perspectiva al máximo. */
const TILT = 0.55;

/**
 * De un punto del recuadro (0 a 1) al de la foto original del que sale su color.
 * El giro y la perspectiva son alrededor del centro de la foto, así que mover el recuadro no mueve la imagen.
 */
export function cropMatrix(size: Size, crop: Crop): Matrix {
  const { width: W, height: H } = turnedSize(size, crop.turns);
  const long = Math.max(W, H);
  // Recuadro → centro de la foto, en partes del lado mayor.
  const toFrame: Matrix = [(crop.w * W) / long, 0, ((crop.x - 0.5) * W) / long, 0, (crop.h * H) / long, ((crop.y - 0.5) * H) / long, 0, 0, 1];
  const a = (-crop.angle * Math.PI) / 180;
  const turn: Matrix = [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
  const tilt: Matrix = [1, 0, 0, 0, 1, 0, crop.horizontal * TILT, crop.vertical * TILT, 1];
  // De ahí a la foto ya girada en cuartos, de 0 a 1.
  const toTurned: Matrix = [long / W, 0, 0.5, 0, long / H, 0.5, 0, 0, 1];
  const back = ([
    [1, 0, 0, 0, 1, 0, 0, 0, 1],
    [0, 1, 0, -1, 0, 1, 0, 0, 1],
    [-1, 0, 1, 0, -1, 1, 0, 0, 1],
    [0, -1, 1, 1, 0, 0, 0, 0, 1],
  ] as Matrix[])[((crop.turns % 4) + 4) % 4];
  const mirror: Matrix = crop.flip ? [-1, 0, 1, 0, 1, 0, 0, 0, 1] : [1, 0, 0, 0, 1, 0, 0, 0, 1];
  return multiply(multiply(multiply(back, mirror), toTurned), multiply(tilt, multiply(turn, toFrame)));
}

const CORNERS: Point[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const EDGE = 1e-4;

/** Si todo el recuadro cae dentro de la foto. Basta con las esquinas: las rectas siguen siendo rectas. */
export function fits(size: Size, crop: Crop): boolean {
  const m = cropMatrix(size, crop);
  return CORNERS.every((c) => {
    const w = m[6] * c[0] + m[7] * c[1] + m[8];
    const [x, y] = project(m, c);
    return w > 0 && x >= -EDGE && y >= -EDGE && x <= 1 + EDGE && y <= 1 + EDGE;
  });
}

/** Encoge el recuadro, acercándolo al centro si hace falta, hasta que no asome ninguna esquina vacía. */
export function fitCrop(size: Size, crop: Crop): Crop {
  if (fits(size, crop)) return crop;
  const scaled = (k: number, pull: number): Crop => {
    const [w, h] = [crop.w * k, crop.h * k];
    const cx = (crop.x + crop.w / 2) * (1 - pull) + 0.5 * pull;
    const cy = (crop.y + crop.h / 2) * (1 - pull) + 0.5 * pull;
    return { ...crop, w, h, x: cx - w / 2, y: cy - h / 2 };
  };
  let best: Crop | null = null;
  for (const pull of [0, 0.25, 0.5, 0.75, 1]) {
    let [low, high] = [0, 1];
    for (let i = 0; i < 22; i++) {
      const mid = (low + high) / 2;
      if (fits(size, scaled(mid, pull))) low = mid;
      else high = mid;
    }
    // Solo se mueve si con eso cabe bastante más.
    if (low > 0 && (!best || low * crop.w > best.w * 1.08)) best = scaled(low, pull);
  }
  return best ?? { ...crop, angle: 0, vertical: 0, horizontal: 0, x: 0, y: 0, w: 1, h: 1 };
}

/** Proporción (ancho / alto) que hay que respetar, o null si es libre. */
export function lockedRatio(size: Size, { aspect, turns }: Pick<Crop, 'aspect' | 'turns'>): number | null {
  if (aspect == null) return null;
  const t = turnedSize(size, turns);
  return aspect === 'original' ? t.width / t.height : aspect;
}

/** El recuadro más grande con esa proporción y el mismo centro. */
export function withAspect(size: Size, crop: Crop, aspect: Crop['aspect']): Crop {
  const next = { ...crop, aspect };
  const ratio = lockedRatio(size, next);
  if (ratio == null) return next;
  const t = turnedSize(size, crop.turns);
  const inUnits = (ratio * t.height) / t.width;
  const [w, h] = inUnits > 1 ? [1, 1 / inUnits] : [inUnits, 1];
  const x = Math.max(0, Math.min(1 - w, crop.x + crop.w / 2 - w / 2));
  const y = Math.max(0, Math.min(1 - h, crop.y + crop.h / 2 - h / 2));
  return fitCrop(size, { ...next, x, y, w, h });
}

export type Grip = { x: -1 | 0 | 1; y: -1 | 0 | 1 };
/** Lado mínimo del recuadro. */
const SMALLEST = 0.06;

/** Arrastra un borde, una esquina o (con 0, 0) el recuadro entero. Se para donde se acaba la foto. */
export function dragCrop(size: Size, start: Crop, grip: Grip, dx: number, dy: number): Crop {
  const at = (k: number): Crop => {
    const [mx, my] = [dx * k, dy * k];
    if (grip.x === 0 && grip.y === 0) return { ...start, x: start.x + mx, y: start.y + my };
    let w = Math.max(SMALLEST, start.w + mx * grip.x);
    let h = Math.max(SMALLEST, start.h + my * grip.y);
    const ratio = lockedRatio(size, start);
    if (ratio != null) {
      const t = turnedSize(size, start.turns);
      const unit = (ratio * t.height) / t.width;
      if (grip.x === 0) w = h * unit;
      else if (grip.y === 0) h = w / unit;
      else if (w / unit > h) h = w / unit;
      else w = h * unit;
    }
    const x = grip.x < 0 ? start.x + start.w - w : grip.x > 0 || ratio == null ? start.x : start.x + (start.w - w) / 2;
    const y = grip.y < 0 ? start.y + start.h - h : grip.y > 0 || ratio == null ? start.y : start.y + (start.h - h) / 2;
    return { ...start, x, y, w, h };
  };
  if (fits(size, at(1))) return at(1);
  if (grip.x === 0 && grip.y === 0) {
    // Moviéndolo entero, si no puede ir en diagonal que al menos resbale por el borde.
    const slide = (mx: number, my: number) => {
      let [low, high] = [0, 1];
      for (let i = 0; i < 16; i++) {
        const mid = (low + high) / 2;
        if (fits(size, { ...start, x: start.x + mx * mid, y: start.y + my * mid })) low = mid;
        else high = mid;
      }
      return low;
    };
    const kx = slide(dx, 0);
    const moved = { ...start, x: start.x + dx * kx };
    let [low, high] = [0, 1];
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2;
      if (fits(size, { ...moved, y: start.y + dy * mid })) low = mid;
      else high = mid;
    }
    return { ...moved, y: start.y + dy * low };
  }
  let [low, high] = [0, 1];
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    if (fits(size, at(mid))) low = mid;
    else high = mid;
  }
  return at(low);
}

/** Un cuarto de vuelta a la derecha, con el recuadro sobre lo mismo. */
export function rotateQuarter(size: Size, crop: Crop): Crop {
  const turned: Crop = {
    ...crop,
    // Con el espejo puesto, girar la imagen a la derecha es girar el original a la izquierda.
    turns: (crop.turns + (crop.flip ? 3 : 1)) % 4,
    x: 1 - crop.y - crop.h,
    y: crop.x,
    w: crop.h,
    h: crop.w,
    vertical: crop.horizontal,
    horizontal: -crop.vertical,
    aspect: typeof crop.aspect === 'number' ? 1 / crop.aspect : crop.aspect,
  };
  return fitCrop(size, turned);
}

/** Espejo de lo que se está viendo: también se reflejan el recuadro y la inclinación. */
export function mirror(crop: Crop): Crop {
  return { ...crop, flip: !crop.flip, x: 1 - crop.x - crop.w, angle: -crop.angle, horizontal: -crop.horizontal };
}
