import { commonScale, findCuts, lookDistance, percentile, scoreSamples, scoreWindow, subjectPresence } from './analysis';
import { photoFraming, smartFraming } from './framing';
import { createId } from './id';
import { beatStep, beatTimes } from './music';
import { aspectOf } from './output';
import { spansWithoutSilence } from './sound';
import { STYLES, type StyleProfile } from './styles';
import type { Clip, EditSettings, MediaItem } from './types';

export const MIN_CLIP = 0.4;
const PHOTO_SECONDS = 2.5;

/** Un archivo con todo lo que hace falta para puntuar sus tramos. */
interface Source {
  media: MediaItem;
  scores: number[];
  cuts: number[];
  /** Lo bueno que es su mejor material, de 0 a 1. */
  quality: number;
}

type Beat = { music: EditSettings['music']; beat: EditSettings['beat'] };

interface Pick {
  media: MediaItem;
  start: number;
  duration: number;
  score: number;
}

/** Orden cronológico cuando se conoce la fecha; si no, se respeta el orden de importación. */
export function orderMedia(media: MediaItem[]): MediaItem[] {
  if (media.some((m) => m.capturedAt == null)) return [...media];
  return [...media].sort((a, b) => (a.capturedAt as number) - (b.capturedAt as number));
}

/** El estilo elegido con los retoques del usuario encima. */
export function effectiveStyle(settings: EditSettings): StyleProfile {
  const style = STYLES[settings.style];
  const tuned = { ...style, shotLength: style.shotLength == null ? null : Math.max(0.5, style.shotLength / settings.pace) };
  switch (settings.priority) {
    case 'action':
      return { ...tuned, idealMotion: 1, weights: { motion: 0.85, sharpness: 0.15 } };
    case 'detail':
      return { ...tuned, idealMotion: 0.25, weights: { motion: 0.2, sharpness: 0.8 } };
    case 'calm':
      return { ...tuned, idealMotion: 0.1, weights: { motion: 0.65, sharpness: 0.35 } };
    default:
      return tuned;
  }
}

function prepare(media: MediaItem[], style: StyleProfile, settings: EditSettings): Source[] {
  const scale = commonScale(media.flatMap((m) => m.samples ?? []));
  return media.map((m) => {
    const samples = m.samples ?? [];
    // Con un sujeto pedido, que aparezca pesa más que cualquier otra cosa.
    const bonus = settings.subject === 'any' ? 0.15 : 0.9;
    const scores = scoreSamples(samples, style, scale, settings.steady).map(
      (s, i) => s + bonus * subjectPresence(m.sightings, samples[i].t, settings.subject),
    );
    const photo = 0.5 + bonus * subjectPresence(m.sightings, 0, settings.subject);
    return { media: m, scores, cuts: findCuts(samples), quality: m.kind === 'photo' ? photo : scores.length ? percentile(scores, 0.85) : 0.5 };
  });
}

/** Números pseudoaleatorios repetibles: la misma versión sale siempre igual. */
function random(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

/**
 * Convierte material y ajustes en una línea de tiempo.
 * Es determinista: con las mismas medidas y ajustes produce siempre el mismo montaje.
 */
export function planMontage(media: MediaItem[], settings: EditSettings): Clip[] {
  const style = effectiveStyle(settings);
  const usable = media.filter((m) => m.use !== 'skip' && (m.kind === 'photo' || m.duration >= MIN_CLIP));
  const ordered = settings.order === 'import' ? usable : orderMedia(usable);
  if (ordered.length === 0) return [];

  const whole = style.shotLength == null || settings.targetDuration == null;
  let picks: Pick[];
  if (whole) {
    picks = wholeTakes(ordered, settings);
  } else {
    const rnd = settings.seed ? random(settings.seed) : null;
    picks = bestMoments(prepare(ordered, style, settings), style, settings, rnd);
    picks = arrange(picks, settings, style);
    if (settings.music?.bpm && settings.beat !== 'off') picks = snapToBeat(picks, settings);
  }

  const output = aspectOf(settings.format);
  let photos = 0;
  return picks.map((p) => {
    const clip: Clip = { id: createId('clip'), mediaId: p.media.id, start: round(p.start), duration: round(p.duration) };
    const smart = settings.reframe === 'smart' ? smartFraming(p.media, p.start, p.duration, output, settings.subject) : undefined;
    const framing = p.media.kind === 'photo' && settings.photoMotion ? photoFraming(smart, photos++) : smart;
    return framing ? { ...clip, framing } : clip;
  });
}

function wholeTakes(media: MediaItem[], settings: EditSettings): Pick[] {
  const picks: Pick[] = [];
  let left = settings.targetDuration ?? Infinity;
  for (const m of media) {
    const spans =
      m.kind === 'photo'
        ? [{ start: 0, end: PHOTO_SECONDS }]
        : settings.silences
          ? spansWithoutSilence(m.sound, m.duration, settings.silenceGap)
          : [{ start: 0, end: m.duration }];
    for (const span of spans) {
      const length = Math.min(span.end - span.start, left);
      if (length < MIN_CLIP) continue;
      picks.push({ media: m, start: span.start, duration: length, score: 0 });
      left -= length;
    }
  }
  return picks;
}

function bestMoments(sources: Source[], style: StyleProfile, settings: EditSettings, rnd: (() => number) | null): Pick[] {
  const target = settings.targetDuration as number;
  const shotLength = style.shotLength as number;
  const wanted = Math.max(1, Math.round(target / shotLength));
  const counts = distribute(sources, wanted, shotLength, rnd);
  const picks: Pick[] = [];
  let shot = settings.seed;
  sources.forEach((source, i) => {
    const lengths = Array.from({ length: counts[i] }, () => shotLength * style.rhythm[shot++ % style.rhythm.length]);
    picks.push(...pickFrom(source, lengths, picks, settings.variety, rnd));
  });
  return fitToTarget(picks, target);
}

/** Cuántos planos salen de cada archivo: los imprescindibles siempre, el resto según lo que ofrecen. */
function distribute(sources: Source[], wanted: number, shotLength: number, rnd: (() => number) | null): number[] {
  const luck = sources.map(() => (rnd ? 0.7 + rnd() * 0.6 : 1));
  const counts = sources.map((): number => 0);
  if (wanted < sources.length) {
    const must = sources.flatMap((s, i) => (s.media.use === 'must' ? [i] : [])).slice(0, wanted);
    must.forEach((i) => (counts[i] = 1));
    const rest = sources.map((_, i) => i).filter((i) => counts[i] === 0);
    const slots = wanted - must.length;
    // No caben todos: el mejor de cada parte del material, para no contar solo el principio.
    for (let k = 0; k < slots; k++) {
      const from = Math.floor((k * rest.length) / slots);
      const to = Math.floor(((k + 1) * rest.length) / slots);
      const ideal = slots === 1 ? 0 : Math.round((k * (rest.length - 1)) / (slots - 1));
      let best = from;
      const value = (j: number) => sources[rest[j]].quality * luck[rest[j]] - Math.abs(j - ideal) * 0.001;
      for (let j = from; j < to; j++) if (value(j) > value(best)) best = j;
      counts[rest[best]] = 1;
    }
    return counts;
  }
  const capacity = sources.map(({ media: m }) => (m.kind === 'photo' ? 1 : Math.max(1, Math.floor(m.duration / (shotLength * 1.15)))));
  let left = wanted;
  for (let i = 0; i < sources.length; i++) {
    counts[i] = 1;
    left--;
  }
  while (left > 0) {
    let best = -1;
    let bestNeed = 0;
    sources.forEach(({ media: m, quality }, i) => {
      if (counts[i] >= capacity[i]) return;
      const need = (Math.sqrt(m.duration) / (counts[i] + 0.4)) * (0.35 + quality) * (m.use === 'must' ? 1.7 : 1) * luck[i];
      if (need > bestNeed) {
        bestNeed = need;
        best = i;
      }
    });
    if (best < 0) break;
    counts[best]++;
    left--;
  }
  return counts;
}

/** Composición de un tramo en tres instantes: con uno solo, bastaría con rozar un plano distinto. */
function looksOf(media: MediaItem, start: number, duration: number): number[][] {
  const samples = media.samples ?? [];
  if (!samples[0]?.look) return [];
  const step = samples.length > 1 ? samples[1].t - samples[0].t : 1;
  return [0.2, 0.5, 0.8].map((p) => {
    const i = Math.round((start + duration * p - samples[0].t) / step);
    return samples[Math.max(0, Math.min(samples.length - 1, i))].look ?? [];
  });
}

/** Parte de un tramo, de 0 a 1, que se parece a lo ya elegido. */
function repetition(looks: number[][], seen: number[][]): number {
  if (looks.length === 0) return 0;
  return looks.filter((look) => seen.some((other) => lookDistance(look, other) < 0.05)).length / looks.length;
}

/** Elige las mejores ventanas de un archivo sin que se pisen y las devuelve en orden. */
function pickFrom(source: Source, lengths: number[], chosen: Pick[], variety: boolean, rnd: (() => number) | null): Pick[] {
  const { media, scores, cuts } = source;
  if (media.kind === 'photo') {
    return lengths.slice(0, 1).map((l) => ({ media, start: 0, duration: Math.max(l, 1.2), score: source.quality }));
  }
  const samples = media.samples ?? [];
  const taken: Pick[] = [];
  const seen = (variety ? chosen : []).flatMap((p) => looksOf(p.media, p.start, p.duration));

  lengths.forEach((wanted, index) => {
    const duration = Math.min(wanted, media.duration);
    const room = media.duration - duration;
    const step = Math.max(0.1, room / 200);
    let best: Pick | null = null;
    // Sin medidas, un punto de partida repartido por el archivo es lo más neutro.
    const neutral = room * ((index + 0.5) / lengths.length);
    for (let start = 0; start <= room + 1e-6; start += step) {
      if (taken.some((p) => start < p.start + p.duration && start + duration > p.start)) continue;
      let score = samples.length
        ? scoreWindow(samples, scores, cuts, start, duration)
        : 0.5 - Math.abs(start - neutral) / (media.duration * 2);
      if (seen.length) score *= 1 - 0.4 * repetition(looksOf(media, start, duration), seen);
      if (rnd) score *= 0.75 + rnd() * 0.5;
      if (!best || score > best.score) best = { media, start, duration, score };
    }
    if (best) {
      taken.push(best);
      if (variety) seen.push(...looksOf(media, best.start, best.duration));
    }
  });
  return taken.sort((a, b) => a.start - b.start);
}

function arrange(picks: Pick[], settings: EditSettings, style: StyleProfile): Pick[] {
  let out = picks;
  if (settings.order === 'best') out = [...picks].sort((a, b) => b.score - a.score);
  if (settings.order === 'mixed') {
    // Una vuelta por todos los archivos, luego otra: dos planos de la misma toma no van seguidos.
    const files = new Map<string, Pick[]>();
    for (const p of picks) files.set(p.media.id, [...(files.get(p.media.id) ?? []), p]);
    out = [];
    const queues = [...files.values()];
    while (queues.some((q) => q.length)) for (const q of queues) if (q.length) out.push(q.shift() as Pick);
  }
  if (style.opensWithBest && settings.order !== 'best' && out.length > 2) {
    const best = out.reduce((top, p, i) => (p.score > out[top].score ? i : top), 0);
    out = [out[best], ...out.filter((_, i) => i !== best)];
  }
  return out;
}

/** Cuánto puede durar un plano sin salirse del archivo ni repetir imágenes de otro. */
function roomOf(pick: Pick, picks: Pick[]): number {
  if (pick.media.kind === 'photo') return PHOTO_SECONDS * 2;
  let end = pick.media.duration;
  for (const other of picks) {
    if (other !== pick && other.media.id === pick.media.id && other.start > pick.start) end = Math.min(end, other.start);
  }
  return end - pick.start;
}

/** Estira o encoge los planos para clavar la duración pedida. */
function fitToTarget(picks: Pick[], target: number): Pick[] {
  const out = picks.map((p) => ({ ...p }));
  for (let pass = 0; pass < 6; pass++) {
    const gap = target - out.reduce((s, p) => s + p.duration, 0);
    if (Math.abs(gap) < 0.01) break;
    const flexible = out
      .map((p) => ({ p, room: gap > 0 ? roomOf(p, out) - p.duration : p.duration - MIN_CLIP }))
      .filter((x) => x.room > 0.001);
    if (flexible.length === 0) break;
    const share = Math.abs(gap) / flexible.length;
    for (const { p, room } of flexible) p.duration += Math.sign(gap) * Math.min(share, room);
  }
  return out;
}

/**
 * Lleva cada corte al golpe más cercano de la música. Si a una toma no le queda material para
 * llegar, retrocede al golpe anterior; si tampoco cabe, conserva su duración.
 */
function snapDurations(items: { duration: number; longest: number }[], settings: Beat): number[] {
  const total = items.reduce((s, p) => s + p.duration, 0);
  const average = total / items.length;
  const beat = 60 / (settings.music?.bpm as number);
  let every = beatStep(settings);
  // Con planos más cortos que un compás hay que cortar también dentro de él.
  while (every > 0.5 && average < beat * every * 1.05) every /= 2;
  const grid = beatTimes(settings.music, total + beat * 8, every);
  let at = 0;
  let ideal = 0;
  return items.map(({ duration, longest }) => {
    ideal += duration;
    const options = grid.filter((g) => g >= at + MIN_CLIP - 1e-6 && g <= at + longest + 1e-6);
    const end = options.length ? options.reduce((a, b) => (Math.abs(b - ideal) < Math.abs(a - ideal) ? b : a)) : at + Math.min(duration, longest);
    const length = end - at;
    at = end;
    return length;
  });
}

function snapToBeat(picks: Pick[], settings: EditSettings): Pick[] {
  const lengths = snapDurations(picks.map((p) => ({ duration: p.duration, longest: roomOf(p, picks) })), settings);
  return picks.map((p, i) => ({ ...p, duration: lengths[i] }));
}

/** Ajusta al ritmo un montaje ya hecho, sin cambiar de planos ni de orden. */
export function alignToBeat(clips: Clip[], media: MediaItem[], settings: Beat): Clip[] {
  if (!settings.music?.bpm || clips.length === 0) return clips;
  const items = clips.map((c) => {
    const item = media.find((m) => m.id === c.mediaId);
    return { duration: c.duration, longest: item?.kind === 'video' ? (item.duration - c.start) / (c.speed ?? 1) : PHOTO_SECONDS * 4 };
  });
  const lengths = snapDurations(items, { music: settings.music, beat: settings.beat === 'off' ? 'beat' : settings.beat });
  return clips.map((c, i) => ({ ...c, duration: round(lengths[i]) }));
}

/** Propone otro tramo del mismo archivo para un clip, distinto de los que ya se usan. */
export function alternateWindow(media: MediaItem, clip: Clip, timeline: Clip[], settings: EditSettings): number | null {
  if (media.kind === 'photo') return null;
  const [source] = prepare([media], effectiveStyle(settings), settings);
  const span = clip.duration * (clip.speed ?? 1);
  const room = media.duration - span;
  if (room < 0.3) return null;
  const used = timeline.filter((c) => c.mediaId === media.id);
  let best: { start: number; score: number } | null = null;
  const step = Math.max(0.1, room / 200);
  for (let start = 0; start <= room + 1e-6; start += step) {
    const overlaps = used.some((c) => Math.min(start + span, c.start + c.duration * (c.speed ?? 1)) - Math.max(start, c.start) > span * 0.25);
    if (overlaps) continue;
    const score = scoreWindow(media.samples ?? [], source.scores, source.cuts, start, span);
    if (!best || score > best.score) best = { start, score };
  }
  return best ? round(best.start) : null;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
