import type { Clip, Framing, MediaItem, Sighting, SubjectKind } from './types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Parte del original que cabe en el formato de salida, sin ampliar. */
export function visibleShare(source: number, output: number): { w: number; h: number } {
  return { w: Math.min(1, output / source), h: Math.min(1, source / output) };
}

/** Parte del cuadro final que ocupa una imagen entera, sin recortar. */
export function insideShare(source: number, output: number): { w: number; h: number } {
  return { w: Math.min(1, source / output), h: Math.min(1, output / source) };
}

/** Rectángulo del original (de 0 a 1) que se ve en un punto del clip. Nunca se sale de la imagen. */
export function frameRect(framing: Framing | null | undefined, source: number, output: number, progress: number, punch = 1): Rect {
  const share = visibleShare(source, output);
  const f = framing ?? { x: 0.5, y: 0.5, zoom: 1 };
  // Suaviza la salida y la llegada para que un movimiento no parezca mecánico.
  const p = progress * progress * (3 - 2 * progress);
  const mix = (a: number, b: number | undefined) => (b == null ? a : a + (b - a) * p);
  const zoom = Math.max(1, mix(f.zoom, f.toZoom)) * punch;
  const w = share.w / zoom;
  const h = share.h / zoom;
  return {
    x: clamp(mix(f.x, f.toX) - w / 2, 0, 1 - w),
    y: clamp(mix(f.y, f.toY) - h / 2, 0, 1 - h),
    w,
    h,
  };
}

const centerOf = ({ box, face }: Sighting) => (face ? { x: face[0], y: face[1] } : { x: box[0] + box[2] / 2, y: box[1] + box[3] / 2 });

/** Superficie común entre dos recuadros, de 0 (separados) a 1 (iguales). */
function overlap(a: Sighting['box'], b: Sighting['box']): number {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a[2] * a[3] + b[2] * b[3] - w * h);
}

/**
 * Une lo visto en instantes seguidos en recorridos de un mismo sujeto y se queda con el principal:
 * primero lo que ha pedido el usuario, después lo más grande, claro y constante. Sin esto, con dos
 * personas en la imagen el encuadre iría de una a otra.
 */
function followSubject(near: Sighting[], wanted: 'any' | SubjectKind): Sighting[] {
  const tracks: Sighting[][] = [];
  for (const seen of [...near].sort((a, b) => a.t - b.t)) {
    let best: Sighting[] | null = null;
    let score = 0;
    for (const track of tracks) {
      const last = track[track.length - 1];
      if (last.kind !== seen.kind || last.t >= seen.t) continue;
      const here = centerOf(seen);
      const there = centerOf(last);
      const reach = 1 - Math.hypot(here.x - there.x, here.y - there.y) / 0.3;
      const match = overlap(last.box, seen.box) + Math.max(0, reach);
      if (match > score && match > 0.35) [best, score] = [track, match];
    }
    if (best) best.push(seen);
    else tracks.push([seen]);
  }
  const weight = (s: Sighting) => s.score * Math.sqrt(s.box[2] * s.box[3]) * (s.kind === wanted ? 3 : s.kind === 'object' ? 0.4 : 1);
  const total = (track: Sighting[]) => track.reduce((sum, s) => sum + weight(s), 0);
  return tracks.reduce((a, b) => (total(b) > total(a) ? b : a));
}

/** Encuadre que sigue al sujeto reconocido. Sin nada reconocido no inventa: queda centrado. */
export function smartFraming(
  media: Pick<MediaItem, 'width' | 'height' | 'sightings' | 'kind'>,
  start: number,
  span: number,
  output: number,
  wanted: 'any' | SubjectKind,
): Framing | undefined {
  if (!media.sightings?.length || !(media.width > 0 && media.height > 0)) return undefined;
  const share = visibleShare(media.width / media.height, output);
  if (share.w > 0.97 && share.h > 0.97) return undefined;
  const near = media.kind === 'photo' ? media.sightings : media.sightings.filter((s) => s.t >= start - 0.6 && s.t <= start + span + 0.6);
  if (near.length === 0) return undefined;

  const track = followSubject(near, wanted).map((s) => ({ t: s.t, ...centerOf(s) }));
  const middle = start + span / 2;
  const mean = (list: typeof track) => ({
    x: list.reduce((s, p) => s + p.x, 0) / list.length,
    y: list.reduce((s, p) => s + p.y, 0) / list.length,
  });
  const inside = (p: { x: number; y: number }) => ({
    x: round(clamp(p.x, share.w / 2, 1 - share.w / 2)),
    y: round(clamp(p.y, share.h / 2, 1 - share.h / 2)),
  });
  const first = track.filter((p) => p.t <= middle);
  const last = track.filter((p) => p.t > middle);
  const from = inside(mean(first.length ? first : track));
  const to = inside(mean(last.length ? last : track));
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  if (distance < 0.05) return { ...inside(mean(track)), zoom: 1 };
  // Un barrido más rápido que esto marea más que ayuda.
  const limit = Math.min(1, (0.14 * span) / distance);
  return {
    ...from,
    zoom: 1,
    toX: round(from.x + (to.x - from.x) * limit),
    toY: round(from.y + (to.y - from.y) * limit),
  };
}

/** Acercamiento lento para las fotos; alterna el sentido para que no se repita. */
export function photoFraming(base: Framing | undefined, index: number): Framing {
  const { x, y } = base ?? { x: 0.5, y: 0.5 };
  return index % 2 === 0 ? { x, y, zoom: 1, toZoom: 1.14 } : { x, y, zoom: 1.14, toZoom: 1 };
}

export const isDefaultFraming = (clip: Clip) => !clip.framing;

const round = (n: number) => Math.round(n * 1000) / 1000;
