import { seen } from './log';
import type { Clip, MediaItem } from './types';

type Rgb = [number, number, number];

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function averageOf(media: MediaItem | undefined, clip: Clip): Rgb | null {
  const span = clip.duration * (clip.speed ?? 1);
  const inside = (media?.samples ?? []).filter((s) => s.rgb && s.t >= clip.start - 0.2 && s.t <= clip.start + span + 0.2);
  if (inside.length === 0) return null;
  return [0, 1, 2].map((c) => inside.reduce((sum, s) => sum + (s.rgb as Rgb)[c], 0) / inside.length) as Rgb;
}

/**
 * Ganancia por canal para que tomas grabadas con distinta luz parezcan del mismo sitio.
 * Se acerca a la toma mediana del montaje, sin pasarse: una escena de noche tiene que seguir siéndolo.
 */
export function matchGains(clips: Clip[], media: MediaItem[], amount: number, inLog?: Set<string>): (Rgb | null)[] {
  const averages = clips.map((c) => {
    const item = media.find((m) => m.id === c.mediaId);
    const average = averageOf(item, c);
    // Lo grabado en Log se midió gris: se compara como se va a ver.
    return average && inLog?.has(c.mediaId) ? seen(average, item?.logCast) : average;
  });
  const known = averages.filter((a) => a != null);
  if (amount <= 0 || known.length < 2) return clips.map(() => null);
  const luma = (c: Rgb) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const goal = middle(known.map(luma));
  const tint = [0, 1, 2].map((c) => middle(known.map((a) => a[c] / Math.max(0.02, luma(a)))));
  return averages.map((a) => {
    if (!a) return null;
    const light = clamp(goal / Math.max(0.02, luma(a)), 0.72, 1.4) ** (amount * 0.7);
    return a.map((v, c) => {
      const cast = clamp(tint[c] / Math.max(0.05, v / Math.max(0.02, luma(a))), 0.8, 1.25) ** (amount * 0.6);
      return Math.round(light * cast * 1000) / 1000;
    }) as Rgb;
  });
}
