import type { Stroke } from './types';

/** Lado mayor de las máscaras en memoria. */
export const MASK_SIZE = 1024;

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Suma un trazo de pincel a una máscara de 0 a 255. Solo recorre lo que el trazo toca. */
export function paintStroke(mask: Uint8Array, width: number, height: number, { path, r, soft, erase }: Stroke): void {
  if (path.length === 0) return;
  const radius = Math.max(0.75, r * Math.max(width, height));
  const line = path.map(([x, y]) => [x * width, y * height]);
  const x0 = Math.max(0, Math.floor(Math.min(...line.map((p) => p[0])) - radius - 1));
  const y0 = Math.max(0, Math.floor(Math.min(...line.map((p) => p[1])) - radius - 1));
  const x1 = Math.min(width, Math.ceil(Math.max(...line.map((p) => p[0])) + radius + 1));
  const y1 = Math.min(height, Math.ceil(Math.max(...line.map((p) => p[1])) + radius + 1));
  const w = x1 - x0;
  if (w <= 0 || y1 <= y0) return;
  const away = new Float32Array(w * (y1 - y0)).fill(Infinity);
  for (let i = 0; i < line.length; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[Math.min(line.length - 1, i + 1)];
    if (i > 0 && i === line.length - 1) break;
    const [vx, vy] = [bx - ax, by - ay];
    const size = vx * vx + vy * vy || 1;
    for (let y = Math.max(y0, Math.floor(Math.min(ay, by) - radius)); y < Math.min(y1, Math.max(ay, by) + radius + 1); y++) {
      for (let x = Math.max(x0, Math.floor(Math.min(ax, bx) - radius)); x < Math.min(x1, Math.max(ax, bx) + radius + 1); x++) {
        const [px, py] = [x + 0.5 - ax, y + 0.5 - ay];
        const t = Math.max(0, Math.min(1, (px * vx + py * vy) / size));
        const d = (px - vx * t) ** 2 + (py - vy * t) ** 2;
        const j = (y - y0) * w + x - x0;
        if (d < away[j]) away[j] = d;
      }
    }
  }
  const edge = Math.max(1, radius * (0.06 + 0.94 * soft));
  for (let j = 0; j < away.length; j++) {
    if (away[j] === Infinity) continue;
    const cover = smooth(Math.max(0, Math.min(1, (radius - Math.sqrt(away[j])) / edge))) * 255;
    if (cover <= 0) continue;
    const i = (y0 + Math.floor(j / w)) * width + x0 + (j % w);
    mask[i] = erase ? Math.min(mask[i], 255 - cover) : Math.max(mask[i], cover);
  }
}
