import { sourceAt } from './scene';
import { clipOffsets, isContinuous, sourceSpan, speedOf } from './timeline';
import type { CaptionLook, CaptionSettings, Clip, MediaItem, Speech, SpokenWord } from './types';
import { MIN_CLIP } from './planner';
import { createId } from './id';

/** Subtítulos: de las palabras de cada archivo a las líneas que se ven en el montaje. */

export const CAPTION_LOOKS: Record<CaptionLook, { name: string; detail: string }> = {
  follow: { name: 'Resaltado', detail: 'Se colorea la palabra que suena.' },
  word: { name: 'De una en una', detail: 'Una palabra grande cada vez.' },
  box: { name: 'Con fondo', detail: 'Se lee sobre cualquier imagen.' },
  plain: { name: 'Limpio', detail: 'Texto blanco, sin nada más.' },
};
export const CAPTION_LOOK_ORDER: CaptionLook[] = ['follow', 'word', 'box', 'plain'];

export const DEFAULT_CAPTIONS: CaptionSettings = { look: 'follow', place: 'bottom', size: 1, color: '#FFD84D', upper: false };

export interface CaptionLine {
  /** Segundos del montaje. */
  from: number;
  to: number;
  words: { text: string; from: number }[];
  /** De dónde sale, para poder corregirla: archivo y posición de su primera y última palabra. */
  mediaId: string;
  first: number;
  last: number;
}

/** Una pausa así de larga separa dos líneas. */
const GAP = 0.7;
const LINGER = 0.35;

/** Letras por línea: en vertical caben menos. */
export function lineLetters(aspect: number, size: number, look: CaptionLook): number {
  if (look === 'word') return 1;
  return Math.round((aspect < 0.7 ? 22 : aspect < 1.1 ? 24 : 42) / Math.max(0.6, size));
}

/** Líneas de un trozo de conversación. Corta en los puntos, en las pausas y cuando ya no caben más letras. */
export function breakLines(words: SpokenWord[], letters: number): { first: number; last: number }[] {
  const lines: { first: number; last: number }[] = [];
  let first = 0;
  let size = 0;
  words.forEach(([text, from], i) => {
    const before = words[i - 1];
    const full = size + text.length > letters;
    if (i > first && (full || from - before[2] > GAP || /[.?!…]$/.test(before[0]) || (/[,;:]$/.test(before[0]) && size > letters * 0.6))) {
      lines.push({ first, last: i - 1 });
      first = i;
      size = 0;
    }
    size += text.length + 1;
  });
  if (words.length > 0) lines.push({ first, last: words.length - 1 });
  return lines;
}

/** Dónde cae un segundo del original dentro de un clip. Es la inversa de `sourceAt`. */
function localOf(clip: Clip, source: number): number {
  const shot = { start: clip.start, duration: clip.duration, speed: speedOf(clip), ramp: clip.ramp ?? null };
  if (!clip.ramp) return (source - clip.start) / shot.speed;
  let low = 0;
  let high = clip.duration;
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2;
    if (sourceAt(shot, mid) < source) low = mid;
    else high = mid;
  }
  return low;
}

/** Una palabra entra en el clip si al menos la mitad de ella suena dentro. */
const inside = ([, from, to]: SpokenWord, start: number, end: number) => (from + to) / 2 >= start && (from + to) / 2 < end;

/** Todas las líneas del montaje, en orden. */
export function captionLines(clips: Clip[], media: MediaItem[], letters: number): CaptionLine[] {
  const speech = new Map(media.flatMap((m) => (m.speech && m.use !== 'skip' ? [[m.id, m.speech] as const] : [])));
  const offsets = clipOffsets(clips);
  const lines: CaptionLine[] = [];
  let i = 0;
  while (i < clips.length) {
    // Varios clips seguidos de la misma toma son una sola conversación.
    let end = i;
    while (isContinuous(clips[end], clips[end + 1])) end++;
    const words = speech.get(clips[i].mediaId)?.words;
    const run = clips.slice(i, end + 1);
    const audible = run.some((c) => (c.volume ?? 1) > 0);
    if (words && audible) {
      const placed = run.flatMap((clip, k) => {
        const at = offsets[i + k];
        return words.flatMap((word, index) =>
          inside(word, clip.start, clip.start + sourceSpan(clip))
            ? [{ index, from: at + Math.max(0, localOf(clip, word[1])), to: at + Math.min(clip.duration, localOf(clip, word[2])) }]
            : [],
        );
      });
      const spoken = placed.map((p): SpokenWord => [words[p.index][0], p.from, p.to]);
      const limit = offsets[end] + clips[end].duration;
      const broken = letters <= 1 ? spoken.map((_, k) => ({ first: k, last: k })) : breakLines(spoken, letters);
      broken.forEach(({ first, last }, n) => {
        const next = broken[n + 1];
        const until = spoken[last][2] + LINGER;
        lines.push({
          from: spoken[first][1],
          to: Math.min(limit, next ? Math.min(until, spoken[next.first][1]) : until),
          words: spoken.slice(first, last + 1).map(([text, from]) => ({ text, from })),
          mediaId: clips[i].mediaId,
          first: placed[first].index,
          last: placed[last].index,
        });
      });
    }
    i = end + 1;
  }
  return lines;
}

/** Línea que toca en un instante y qué palabra de ella suena. */
export function captionAt(lines: CaptionLine[], t: number): { line: number; word: number } | null {
  let low = 0;
  let high = lines.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (lines[mid].from <= t + 1e-6) low = mid;
    else high = mid - 1;
  }
  const line = lines[low];
  if (!line || t < line.from - 1e-6 || t >= line.to) return null;
  let word = 0;
  while (word < line.words.length - 1 && line.words[word + 1].from <= t + 1e-6) word++;
  return { line: low, word };
}

/** Cambia el texto de una línea repartiendo su tiempo entre las palabras nuevas, según lo largas que son. */
export function rewrite(speech: Speech, first: number, last: number, text: string): Speech {
  const { words } = speech;
  const from = words[first][1];
  const to = words[last][2];
  const next = text.split(/\s+/).filter(Boolean);
  let changed: SpokenWord[];
  if (next.length === last - first + 1) {
    // Solo se han corregido letras: cada palabra conserva su instante.
    changed = next.map((word, i) => [word, words[first + i][1], words[first + i][2]]);
  } else {
    const total = next.reduce((sum, w) => sum + w.length + 1, 0) || 1;
    let at = from;
    changed = next.map((word) => {
      const start = at;
      at += ((to - from) * (word.length + 1)) / total;
      return [word, Math.round(start * 100) / 100, Math.round(at * 100) / 100];
    });
  }
  return { ...speech, words: [...words.slice(0, first), ...changed, ...words.slice(last + 1)] };
}

/** Quita del montaje lo que se dice entre dos palabras de un archivo, con imagen y todo. */
export function cutWords(clips: Clip[], mediaId: string, speech: Speech, first: number, last: number): Clip[] {
  const { words } = speech;
  // Se corta por la mitad del hueco con las palabras vecinas, para no morder ninguna.
  const edge = (a: SpokenWord | undefined, b: SpokenWord | undefined, own: number, by: number) => (a && b && b[1] - a[2] < 0.6 ? (a[2] + b[1]) / 2 : own + by);
  const from = edge(words[first - 1], words[first], words[first][1], -0.12);
  const to = edge(words[last], words[last + 1], words[last][2], 0.12);
  let touched = false;
  const next = clips.flatMap((clip) => {
    const end = clip.start + sourceSpan(clip);
    if (clip.mediaId !== mediaId || to <= clip.start + 0.02 || from >= end - 0.02) return [clip];
    touched = true;
    const speed = speedOf(clip);
    const { ramp: _, ...plain } = clip;
    const parts: Clip[] = [];
    // Un resto más corto que el mínimo no se ve: es mejor que se vaya con la frase.
    if ((from - clip.start) / speed >= MIN_CLIP / 2) parts.push({ ...plain, duration: (from - clip.start) / speed });
    if ((end - to) / speed >= MIN_CLIP / 2) {
      parts.push({ ...plain, id: parts.length ? createId('clip') : clip.id, start: to, duration: (end - to) / speed, ...(parts.length ? { transition: 'cut' as const, sound: 'none' as const } : null) });
    }
    return parts;
  });
  return touched ? next : clips;
}

/** Texto para guardar aparte, con el formato que entienden los reproductores y las redes. */
export function toSrt(lines: CaptionLine[]): string {
  const stamp = (t: number) => {
    const ms = Math.round(t * 1000);
    const two = (n: number) => String(n).padStart(2, '0');
    return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`;
  };
  return lines.map((l, i) => `${i + 1}\n${stamp(l.from)} --> ${stamp(l.to)}\n${l.words.map((w) => w.text).join(' ')}\n`).join('\n');
}

/** Archivos en los que se puede oír hablar y que todavía no se han escuchado. */
export function pendingSpeech(media: MediaItem[]): MediaItem[] {
  return media.filter((m) => m.kind === 'video' && m.use !== 'skip' && m.hasAudio !== false && m.speech === undefined);
}
