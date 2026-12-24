import { commonScale, findCuts, lookDistance, percentile, scoreSamples, scoreWindow, subjectPresence } from './analysis';
import { fpsOf, SMOOTH } from './cadence';
import { photoFraming, smartFraming } from './framing';
import { createId } from './id';
import { beatStep, beatTimes, dropTime } from './music';
import { aspectOf } from './output';
import { SLOWEST } from './ramp';
import { spansWithoutSilence } from './sound';
import { arcLengths, makeArc, portray, roleAt, tension, type Arc, type Portrait } from './story';
import { STYLES, type StyleProfile } from './styles';
import { tasteBonus, tasteLength, type Taste } from './taste';
import type { Clip, ClipNote, EditSettings, MediaItem, Trait } from './types';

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

/** Todo el material seguido y entero, para montarlo a mano. */
export function layOut(media: MediaItem[]): Clip[] {
  return media
    .filter((m) => m.use !== 'skip')
    .map((m) => ({ id: createId('clip'), mediaId: m.id, start: 0, duration: m.kind === 'photo' ? PHOTO_SECONDS : Math.max(MIN_CLIP, m.duration) }));
}

/** Orden cronológico cuando se conoce la fecha; si no, se respeta el orden de importación. */
export function orderMedia(media: MediaItem[]): MediaItem[] {
  if (media.some((m) => m.capturedAt == null)) return [...media];
  return [...media].sort((a, b) => (a.capturedAt as number) - (b.capturedAt as number));
}

/** El estilo elegido con los retoques del usuario encima. */
export function effectiveStyle(settings: EditSettings, taste?: Taste | null): StyleProfile {
  const style = STYLES[settings.style];
  const tuned = { ...style, shotLength: style.shotLength == null ? null : Math.max(0.5, (style.shotLength / settings.pace) * tasteLength(taste)) };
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

function prepare(media: MediaItem[], style: StyleProfile, settings: EditSettings, taste?: Taste | null): Source[] {
  const scale = commonScale(media.flatMap((m) => m.samples ?? []));
  return media.map((m) => {
    const samples = m.samples ?? [];
    // Con un sujeto pedido, que aparezca pesa más que cualquier otra cosa.
    const bonus = settings.subject === 'any' ? 0.15 : 0.9;
    const scores = scoreSamples(samples, style, scale, settings.steady).map(
      (s, i) => s + bonus * subjectPresence(m.sightings, samples[i].t, settings.subject) + tasteBonus(taste, taste ? portray(m, samples[i].t, 0, scale).traits : []),
    );
    const photo = 0.5 + bonus * subjectPresence(m.sightings, 0, settings.subject) + tasteBonus(taste, taste ? portray(m, 0, 0, scale).traits : []);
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
export function planMontage(media: MediaItem[], settings: EditSettings, taste: Taste | null = null): Clip[] {
  const style = effectiveStyle(settings, taste);
  const usable = media.filter((m) => m.use !== 'skip' && (m.kind === 'photo' || m.duration >= MIN_CLIP));
  const ordered = settings.order === 'import' ? usable : orderMedia(usable);
  if (ordered.length === 0) return [];

  const whole = style.shotLength == null || settings.targetDuration == null;
  const scale = commonScale(ordered.flatMap((m) => m.samples ?? []));
  const portrait = (p: Pick) => portray(p.media, p.start, p.duration, scale);
  let picks: Pick[];
  let arc: Arc | null = null;
  if (whole) {
    picks = wholeTakes(ordered, settings);
  } else {
    const rnd = settings.seed ? random(settings.seed) : null;
    picks = bestMoments(prepare(ordered, style, settings, taste), style, settings, rnd);
    const total = picks.reduce((sum, p) => sum + p.duration, 0);
    if (settings.arc && picks.length > 3) arc = makeArc(total, dropTime(settings.music, total));
    const lengths = arc ? arcLengths(picks.length, arc, style.rhythm, settings.seed) : null;
    picks = settings.order === 'story' && picks.length > 3 ? tellStory(picks, portrait, lengths, arc ?? makeArc(total, null), style) : arrange(picks, settings, style);
    if (lengths) picks = fitToTarget(reshape(picks, lengths), total);
    if (settings.music?.bpm && settings.beat !== 'off') picks = snapToBeat(picks, settings);
  }

  const notes = whole ? null : takeNotes(picks, portrait, arc);
  const ramped = notes && settings.ramps ? addRamps(picks, notes) : null;
  const output = aspectOf(settings.format);
  let photos = 0;
  return picks.map((p, i) => {
    const ramp = ramped?.[i];
    const clip: Clip = {
      id: createId('clip'),
      mediaId: p.media.id,
      start: round(ramp?.start ?? p.start),
      duration: round(p.duration),
      ...(ramp ? { ramp: 'hit' as const, speed: ramp.speed } : null),
      ...(notes ? { note: notes[i] } : null),
    };
    const smart = settings.fit === 'fill' && settings.reframe === 'smart' ? smartFraming(p.media, p.start, p.duration, output, settings.subject) : undefined;
    const framing = p.media.kind === 'photo' && settings.photoMotion ? photoFraming(smart, photos++) : smart;
    return framing ? { ...clip, framing } : clip;
  });
}

function takeNotes(picks: Pick[], portrait: (p: Pick) => Portrait, arc: Arc | null): ClipNote[] {
  let at = 0;
  return picks.map((p, i) => {
    const role = arc ? roleAt(arc, at, p.duration, i, picks.length) : i === 0 ? 'open' : i === picks.length - 1 ? 'close' : 'build';
    at += p.duration;
    return { role, traits: portrait(p).traits };
  });
}

/** Rasgos de un clip que ya está en la línea de tiempo, para explicarlo después de cambiarlo. */
export function traitsOf(clip: Clip, media: MediaItem[]): Trait[] {
  const item = media.find((m) => m.id === clip.mediaId);
  return item ? portray(item, clip.start, clip.duration * (clip.speed ?? 1), commonScale(media.flatMap((m) => m.samples ?? []))).traits : [];
}

/**
 * Ordena por estructura: abre situando (o enganchando, según el estilo), sube la tensión, guarda lo
 * más movido para el momento fuerte y cierra en calma. Entre dos planos seguidos busca cambiar de
 * toma y de escala: un general junto a un detalle funciona mejor que dos generales.
 */
function tellStory(picks: Pick[], portrait: (p: Pick) => Portrait, lengths: number[] | null, arc: Arc, style: StyleProfile): Pick[] {
  const known = picks.map((pick) => ({ pick, ...portrait(pick) }));
  type Known = (typeof known)[number];
  const byEnergy = [...known].sort((a, b) => a.energy - b.energy);
  // La posición entre los demás reparte mejor que el valor: siempre hay un más tranquilo y un más movido.
  const rank = new Map(byEnergy.map((k, i) => [k, i / (byEnergy.length - 1)]));
  const top = Math.max(...known.map((k) => k.pick.score)) || 1;
  const worth = (k: Known) => k.pick.score / top;
  const wide = (k: Known) => (k.traits.includes('wide') ? 0.25 : 0);
  const left = new Set(known);
  const take = (cost: (k: Known) => number): Known => {
    const best = [...left].reduce((a, b) => (cost(b) < cost(a) ? b : a));
    left.delete(best);
    return best;
  };

  const open = take((k) => (style.opensWithBest ? -worth(k) - 0.6 * rank.get(k)! : 0.7 * Math.abs(rank.get(k)! - 0.3) - 0.6 * worth(k) - wide(k)));
  const close = take((k) => 0.8 * rank.get(k)! - 0.4 * worth(k) - wide(k) + (k.pick.media.id === open.pick.media.id ? 0.2 : 0));
  const out = [open];
  const span = arc.total / picks.length;
  let at = lengths?.[0] ?? span;
  while (left.size) {
    const length = lengths?.[out.length] ?? span;
    const goal = tension(arc, at + length / 2);
    const before = out[out.length - 1];
    out.push(
      take((k) => {
        const sameFile = k.pick.media.id === before.pick.media.id ? 0.45 : 0;
        const sameScale = k.size != null && before.size != null && Math.abs(Math.sqrt(k.size) - Math.sqrt(before.size)) < 0.12 ? 0.16 : 0;
        const alike = lookDistance(k.look, before.look) < 0.05 ? 0.25 : 0;
        return Math.abs(rank.get(k)! - goal) - 0.2 * worth(k) + sameFile + sameScale + alike;
      }),
    );
    at += length;
  }
  return [...out, close].map((k) => k.pick);
}

/** Hueco libre alrededor de un plano dentro de su archivo. */
function freeSpan(pick: Pick, picks: Pick[]): { from: number; to: number } {
  let from = 0;
  let to = pick.media.duration;
  for (const other of picks) {
    if (other === pick || other.media.id !== pick.media.id) continue;
    if (other.start >= pick.start) to = Math.min(to, other.start);
    else from = Math.max(from, other.start + other.duration);
  }
  return { from, to };
}

/** Cambia la duración de cada plano sin perder su centro, que es lo que se eligió. */
function reshape(picks: Pick[], lengths: number[]): Pick[] {
  const out = picks.map((p) => ({ ...p }));
  out.forEach((p, i) => {
    if (p.media.kind === 'photo') {
      p.duration = Math.max(1, Math.min(PHOTO_SECONDS * 2, lengths[i]));
      return;
    }
    const { from, to } = freeSpan(p, out);
    const middle = p.start + p.duration / 2;
    p.duration = Math.min(Math.max(MIN_CLIP, lengths[i]), to - from);
    p.start = Math.max(from, Math.min(to - p.duration, middle - p.duration / 2));
  });
  return out;
}

/** Velocidad media de un plano que frena en el centro. */
const RAMP_SPEED = 1.5;
const RAMP_FASTEST = 2.8;

/**
 * Frena en el centro los planos con más acción del momento fuerte. Como mucho, uno de cada tres.
 * Un vídeo de 30 imágenes por segundo no da para cámara lenta: en él se acelera el resto y el centro queda a su
 * velocidad. Si la toma no es lo bastante larga, se deja como está antes que verla a saltos.
 */
function addRamps(picks: Pick[], notes: ClipNote[]): ({ start: number; speed: number } | null)[] {
  let left = Math.max(1, Math.round(picks.length / 3));
  let last = -2;
  return picks.map((p, i) => {
    const fits = p.media.kind === 'video' && p.duration >= 0.9 && notes[i].role === 'peak' && !notes[i].traits.includes('calm');
    if (!fits || left === 0 || i - last < 2) return null;
    const { from, to } = freeSpan(p, picks);
    const needed = SMOOTH / (fpsOf(p.media) * SLOWEST);
    const speed = Math.min(Math.max(RAMP_SPEED, needed), RAMP_FASTEST, (to - from) / p.duration);
    if (speed < needed) return null;
    const span = p.duration * speed;
    left--;
    last = i;
    return { speed: round(speed), start: Math.max(from, Math.min(to - span, p.start + p.duration / 2 - span / 2)) };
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
