import type { Patch, Point } from './types';

export interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** Distancia de un punto a un trazo. */
function toPath(x: number, y: number, path: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const [ax, ay] = path[i];
    const [bx, by] = path[Math.min(path.length - 1, i + 1)];
    const [vx, vy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)));
    best = Math.min(best, (x - ax - vx * t) ** 2 + (y - ay - vy * t) ** 2);
  }
  return Math.sqrt(best);
}

/** Vuelve hacia dentro lo que se sale por un borde. */
const reflect = (v: number, size: number) => {
  const r = v < 0 ? -v - 1 : v >= size ? 2 * size - 1 - v : v;
  return Math.max(0, Math.min(size - 1, r));
};

/**
 * Rellena los huecos de un mapa a partir de lo que hay alrededor, sin escalones: se reduce a la mitad una y
 * otra vez hasta que no quedan huecos, y se vuelve a subir. `weight` es 1 donde se conoce el valor y 0 donde no.
 */
export function fillHoles(value: Float32Array, weight: Float32Array, width: number, height: number, channels: number): void {
  if (width <= 1 && height <= 1) return;
  const [w, h] = [Math.max(1, (width + 1) >> 1), Math.max(1, (height + 1) >> 1)];
  const small = new Float32Array(w * h * channels);
  const smallWeight = new Float32Array(w * h);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [i, j] = [y * width + x, (y >> 1) * w + (x >> 1)];
      if (weight[i] === 0) continue;
      smallWeight[j] += weight[i];
      for (let c = 0; c < channels; c++) small[j * channels + c] += value[i * channels + c] * weight[i];
    }
  }
  for (let j = 0; j < w * h; j++) {
    if (smallWeight[j] === 0) continue;
    for (let c = 0; c < channels; c++) small[j * channels + c] /= smallWeight[j];
    smallWeight[j] = Math.min(1, smallWeight[j]);
  }
  fillHoles(small, smallWeight, w, h, channels);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const missing = 1 - weight[i];
      if (missing <= 0) continue;
      const [fx, fy] = [Math.max(0, Math.min(w - 1, (x - 0.5) / 2)), Math.max(0, Math.min(h - 1, (y - 0.5) / 2))];
      const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
      const [x1, y1] = [Math.min(w - 1, x0 + 1), Math.min(h - 1, y0 + 1)];
      const [tx, ty] = [fx - x0, fy - y0];
      for (let c = 0; c < channels; c++) {
        const from = (px: number, py: number) => small[(py * w + px) * channels + c];
        const up = (from(x0, y0) * (1 - tx) + from(x1, y0) * tx) * (1 - ty) + (from(x0, y1) * (1 - tx) + from(x1, y1) * tx) * ty;
        value[i * channels + c] = value[i * channels + c] * weight[i] + up * missing;
      }
    }
  }
}

/** Zona de la foto, en puntos, que cambia un retoque. */
export function patchBounds({ path, r }: Pick<Patch, 'path' | 'r'>, width: number, height: number) {
  const reach = r * Math.max(width, height) * 1.25 + 3;
  const xs = path.map((p) => p[0] * width);
  const ys = path.map((p) => p[1] * height);
  const x = Math.max(0, Math.floor(Math.min(...xs) - reach));
  const y = Math.max(0, Math.floor(Math.min(...ys) - reach));
  return { x, y, width: Math.min(width, Math.ceil(Math.max(...xs) + reach)) - x, height: Math.min(height, Math.ceil(Math.max(...ys) + reach)) - y };
}

/**
 * Tapa una zona con la textura de otra y la luz de su propio borde. `read` entrega un rectángulo de la foto,
 * que puede salirse de ella; devuelve solo el rectángulo cambiado.
 */
export function healPatch(patch: Patch, size: { width: number; height: number }, read: (x: number, y: number, width: number, height: number) => Pixels): Pixels & { x: number; y: number } {
  const { width: W, height: H } = size;
  const long = Math.max(W, H);
  const box = patchBounds(patch, W, H);
  const r = Math.max(1, patch.r * long);
  const path = patch.path.map(([x, y]): Point => [x * W, y * H]);
  const [ox, oy] = [Math.round(patch.dx * W), Math.round(patch.dy * H)];
  const here = read(box.x, box.y, box.width, box.height);
  // Lo que se copia puede asomar por un borde: se lee lo que haya y se refleja lo que falte.
  const sx = Math.max(0, Math.min(W - 1, box.x + ox));
  const sy = Math.max(0, Math.min(H - 1, box.y + oy));
  const from = read(sx, sy, Math.max(1, Math.min(W, box.x + ox + box.width) - sx), Math.max(1, Math.min(H, box.y + oy + box.height) - sy));
  const n = box.width * box.height;
  const away = new Float32Array(n);
  const diff = new Float32Array(n * 3);
  const known = new Float32Array(n);
  const copy = new Uint8ClampedArray(n * 3);
  const ring = Math.max(2, r * 0.2);
  for (let y = 0; y < box.height; y++) {
    for (let x = 0; x < box.width; x++) {
      const i = y * box.width + x;
      away[i] = toPath(box.x + x + 0.5, box.y + y + 0.5, path);
      const j = (reflect(box.y + oy + y - sy, from.height) * from.width + reflect(box.x + ox + x - sx, from.width)) * 4;
      for (let c = 0; c < 3; c++) copy[i * 3 + c] = from.data[j + c];
      if (away[i] >= r && away[i] <= r + ring) {
        known[i] = 1;
        for (let c = 0; c < 3; c++) diff[i * 3 + c] = here.data[i * 4 + c] - from.data[j + c];
      }
    }
  }
  fillHoles(diff, known, box.width, box.height, 3);
  const out = new Uint8ClampedArray(here.data);
  const feather = Math.max(1, r * 0.18);
  for (let i = 0; i < n; i++) {
    const t = Math.max(0, Math.min(1, (r - away[i]) / feather));
    if (t === 0) continue;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = here.data[i * 4 + c] * (1 - t) + (copy[i * 3 + c] + diff[i * 3 + c]) * t;
  }
  return { data: out, x: box.x, y: box.y, width: box.width, height: box.height };
}

/** Busca cerca una zona que continúe bien el borde de la que se quiere tapar. Trabaja con la foto en pequeño. */
export function findSource({ data, width, height }: Pixels, path: Point[], radius: number): { dx: number; dy: number } {
  const long = Math.max(width, height);
  const r = Math.max(1.5, radius * long);
  const line = path.map(([x, y]): Point => [x * width, y * height]);
  const thin = line.filter((_, i) => i % Math.max(1, Math.floor(line.length / 14)) === 0 || i === line.length - 1);
  const rim: Point[] = [];
  const inside: Point[] = [];
  for (const [px, py] of thin) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const at: Point = [px + Math.cos(a) * r * 1.12, py + Math.sin(a) * r * 1.12];
      if (toPath(at[0], at[1], line) >= r * 1.02 && at[0] >= 0 && at[1] >= 0 && at[0] < width && at[1] < height) rim.push(at);
      if (k % 4 === 0) inside.push([px + Math.cos(a) * r * 0.55, py + Math.sin(a) * r * 0.55]);
    }
    inside.push([px, py]);
  }
  const pixel = (x: number, y: number) => (Math.floor(y) * width + Math.floor(x)) * 4;
  let best = { score: Infinity, dx: 0, dy: 0 };
  for (const reach of [2.15, 2.8, 3.8, 5.4, 8]) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const [dx, dy] = [Math.cos(a) * r * reach, Math.sin(a) * r * reach];
      // Ni fuera de la foto ni encima de lo que se quiere quitar.
      if (thin.some(([x, y]) => x + dx < r || y + dy < r || x + dx > width - r || y + dy > height - r || toPath(x + dx, y + dy, line) < r * 2.02)) continue;
      const mean = [0, 0, 0];
      const square = [0, 0, 0];
      let count = 0;
      for (const [x, y] of rim) {
        if (x + dx < 0 || y + dy < 0 || x + dx >= width || y + dy >= height) continue;
        const [i, j] = [pixel(x, y), pixel(x + dx, y + dy)];
        count++;
        for (let c = 0; c < 3; c++) {
          const d = data[i + c] - data[j + c];
          mean[c] += d;
          square[c] += d * d;
        }
      }
      if (count < rim.length * 0.7 || count === 0) continue;
      const spread = square.reduce((sum, s, c) => sum + s / count - (mean[c] / count) ** 2, 0);
      const shift = mean.reduce((sum, m) => sum + Math.abs(m / count), 0);
      // Que dentro de lo copiado no haya otra cosa: su interior tiene que parecerse a su propio borde.
      let odd = 0;
      for (const [x, y] of inside) {
        const j = pixel(Math.max(0, Math.min(width - 1, x + dx)), Math.max(0, Math.min(height - 1, y + dy)));
        const near = rim[Math.floor(rim.length / 2)];
        const m = pixel(Math.max(0, Math.min(width - 1, near[0] + dx)), Math.max(0, Math.min(height - 1, near[1] + dy)));
        for (let c = 0; c < 3; c++) odd += (data[j + c] - data[m + c]) ** 2 / inside.length;
      }
      const score = spread + shift * 4 + odd * 0.35 + reach * 12;
      if (score < best.score) best = { score, dx: dx / width, dy: dy / height };
    }
  }
  if (Number.isFinite(best.score)) return best;
  // No cabe en ningún sitio: lo menos malo es el lado con más foto.
  const [cx, cy] = [line[0][0] / width, line[0][1] / height];
  return { dx: (cx > 0.5 ? -1 : 1) * Math.min(0.5, (r * 2.4) / width), dy: cy > 0.5 ? -0.01 : 0.01 };
}
