import { commonScale, percentile, type Scale } from './analysis';
import { speechMask } from './sound';
import type { ClipNote, MediaItem, Role, StyleId, SubjectKind, Trait } from './types';

/** Estructura de un montaje: dónde respira, dónde aprieta y qué papel hace cada plano. */

export interface Arc {
  /** Segundo del momento fuerte. */
  peak: number;
  /** Segundo en el que deja de apretar. */
  calm: number;
  total: number;
}

/** Con música manda su golpe; sin ella, el momento fuerte cae pasada la mitad. */
export function makeArc(total: number, drop: number | null): Arc {
  const peak = drop ?? total * 0.56;
  return { peak, total, calm: Math.min(total * 0.88, peak + Math.max(total * 0.3, 3)) };
}

/** Tensión en un instante, de 0 a 1. Sube hasta el momento fuerte, lo aguanta y cierra en calma. */
export function tension(arc: Arc, t: number): number {
  if (t < arc.peak) return 0.18 + 0.42 * (t / arc.peak) ** 1.4;
  if (t < arc.calm) return 1 - 0.2 * ((t - arc.peak) / (arc.calm - arc.peak));
  return 0.12;
}

export function roleAt(arc: Arc, start: number, duration: number, index: number, count: number): Role {
  if (index === 0) return 'open';
  if (index === count - 1) return 'close';
  const middle = start + duration / 2;
  if (middle >= arc.calm) return 'close';
  return middle >= arc.peak - 0.05 ? 'peak' : 'build';
}

/** Cuánto dura un plano respecto a la media: cuanta más tensión, más corto. */
const stretch = (level: number) => 1.55 - 0.95 * level;

/** Duraciones que siguen la curva de tensión, con la variación propia del estilo. */
export function arcLengths(count: number, arc: Arc, rhythm: number[], seed = 0): number[] {
  const lengths: number[] = [];
  let at = 0;
  const average = arc.total / count;
  for (let i = 0; i < count; i++) {
    const length = average * stretch(tension(arc, at + average / 2)) * (0.6 + 0.4 * rhythm[(i + seed) % rhythm.length]);
    lengths.push(length);
    at += length;
  }
  const scale = arc.total / at;
  return lengths.map((l) => l * scale);
}

/** Lo que se sabe de un tramo, medido y reconocido. */
export interface Portrait {
  /** 0 a 1 respecto a todo el material. */
  energy: number;
  /** Parte del cuadro que ocupa el sujeto principal; null si no se ha reconocido nada. */
  size: number | null;
  voice: number;
  traits: Trait[];
  look: number[] | undefined;
}

export function portray(media: MediaItem, start: number, span: number, scale: Scale): Portrait {
  const inside = <T extends { t: number }>(list: T[] | null | undefined, slack: number) => (list ?? []).filter((s) => s.t >= start - slack && s.t <= start + span + slack);
  const samples = inside(media.samples, 0.2);
  const mean = (pick: (s: (typeof samples)[number]) => number) => (samples.length ? samples.reduce((sum, s) => sum + pick(s), 0) / samples.length : 0);
  const energy = samples.length ? Math.min(1, mean((s) => s.motion) / scale.motion) : media.kind === 'photo' ? 0.1 : 0.4;
  const sharp = samples.length ? Math.min(1, mean((s) => s.sharpness) / scale.sharpness) : 0.5;
  const seen = media.kind === 'photo' ? (media.sightings ?? []) : inside(media.sightings, 0.6);
  const main = seen.reduce<(typeof seen)[number] | null>((a, b) => (!a || b.box[2] * b.box[3] * b.score > a.box[2] * a.box[3] * a.score ? b : a), null);
  const size = main ? main.box[2] * main.box[3] : null;

  let voice = 0;
  if (media.sound) {
    const mask = speechMask(media.sound);
    const from = Math.floor(start / media.sound.step);
    const part = mask.slice(from, Math.max(from + 1, Math.ceil((start + span) / media.sound.step)));
    voice = part.filter(Boolean).length / Math.max(1, part.length);
  }

  const traits: Trait[] = [];
  if (media.use === 'must') traits.push('must');
  if (main) traits.push(main.kind);
  if (size != null && size > 0.28) traits.push('close');
  else if (size != null && size < 0.07) traits.push('wide');
  if (voice > 0.35) traits.push('voice');
  if (energy > 0.62) traits.push('motion');
  else if (samples.length && energy < 0.25) traits.push('calm');
  if (samples.length && sharp > 0.72) traits.push('sharp');
  return { energy, size, voice, traits, look: samples[Math.floor(samples.length / 2)]?.look };
}

const ROLES: Record<Role, string> = { open: 'Apertura', build: 'Desarrollo', peak: 'Momento fuerte', close: 'Cierre' };
const TRAITS: Record<Trait, string> = {
  must: 'imprescindible',
  person: 'se ven personas',
  animal: 'se ve un animal',
  food: 'se ve comida o bebida',
  vehicle: 'se ve un vehículo',
  object: 'se ve un objeto',
  wide: 'plano general',
  close: 'plano cercano',
  motion: 'mucha acción',
  calm: 'imagen tranquila',
  sharp: 'muy nítido',
  voice: 'alguien habla',
};

export const roleName = (role: Role) => ROLES[role];

const LIKED: Record<Trait, string> = {
  must: 'imprescindibles',
  person: 'personas',
  animal: 'animales',
  food: 'comida',
  vehicle: 'vehículos',
  object: 'objetos',
  wide: 'planos generales',
  close: 'planos cercanos',
  motion: 'acción',
  calm: 'momentos tranquilos',
  sharp: 'planos muy nítidos',
  voice: 'gente hablando',
};
/** El mismo rasgo, dicho como algo que gusta o no gusta. */
export const traitLiked = (trait: Trait) => LIKED[trait];

/** Por qué está un plano donde está, en una frase corta y solo con cosas medidas. */
export function explain(note: ClipNote): string {
  return [ROLES[note.role], ...note.traits.slice(0, 3).map((t) => TRAITS[t])].join(' · ');
}

export interface Suggestion {
  style: StyleId;
  reason: string;
}

const DAY = 86_400_000;

/**
 * Propone un estilo mirando lo medido en todo el material. Son reglas sencillas y por eso se
 * explican: quien edita ve en qué se ha basado y puede cambiarlo.
 */
export function suggestStyle(media: MediaItem[]): Suggestion {
  const used = media.filter((m) => m.use !== 'skip');
  const videos = used.filter((m) => m.kind === 'video');
  const photos = used.length - videos.length;
  const share = (kind: SubjectKind) => used.filter((m) => m.sightings?.some((s) => s.kind === kind)).length / Math.max(1, used.length);
  const voiced = videos.map((m) => (m.sound ? speechMask(m.sound).filter(Boolean).length / Math.max(1, m.sound.level.length) : 0));
  const voice = videos.length ? voiced.reduce((a, b) => a + b, 0) / videos.length : 0;
  const samples = videos.flatMap((m) => m.samples ?? []);
  const motion = percentile(samples.map((s) => s.motion), 0.5);
  const longest = Math.max(0, ...videos.map((m) => m.duration));
  // Varias personas en el mismo instante, y no una sola que aparece muchas veces.
  const groups = used.filter((m) => {
    const people = (m.sightings ?? []).filter((s) => s.kind === 'person');
    return people.some((s) => people.filter((o) => o.t === s.t).length >= 3);
  }).length;
  const dates = used.flatMap((m) => (m.capturedAt == null ? [] : [m.capturedAt]));
  const spread = dates.length > 1 ? Math.max(...dates) - Math.min(...dates) : 0;

  if (used.length > 2 && photos / used.length >= 0.6) return { style: 'memories', reason: 'casi todo son fotos' };
  if (voice > 0.5 && motion < 0.05 && longest > 25) return { style: 'podcast', reason: 'son tomas largas en las que alguien habla' };
  if (share('food') >= 0.4) return { style: 'food', reason: 'en muchas tomas se ve comida o bebida' };
  if (groups / Math.max(1, used.length) >= 0.4) return { style: 'event', reason: 'hay grupos de gente en muchas tomas' };
  if (motion > 0.085) return { style: 'sport', reason: 'hay mucho movimiento' };
  if (spread > DAY) return { style: 'travel', reason: 'las tomas son de varios días' };
  if (voice > 0.3 && share('person') > 0.3) return { style: 'vlog', reason: 'alguien habla a cámara' };
  if (share('object') >= 0.5 && share('person') < 0.3 && motion < 0.05) return { style: 'product', reason: 'son planos quietos de objetos' };
  if (videos.length > 0 && videos.filter((m) => m.height > m.width).length / videos.length > 0.6 && longest < 15) return { style: 'social', reason: 'son vídeos cortos y verticales' };
  return { style: 'cinematic', reason: 'son imágenes variadas y sin voz que mande' };
}

export const materialScale = (media: MediaItem[]) => commonScale(media.flatMap((m) => m.samples ?? []));
