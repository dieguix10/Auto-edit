import { DEFAULT_COLOR } from './color';
import { NO_DESIGN, NO_EFFECTS } from './effects';
import { chooseTrack } from './music';
import type { EditSettings, EffectSettings, LookId, SoundDesign, StyleId, TransitionChoice, TransitionKind, TransitionLevel } from './types';

export interface StyleProfile {
  id: StyleId;
  name: string;
  /** Una línea para la portada: qué sale, no cómo se hace. */
  promise: string;
  summary: string;
  /** Duración orientativa de cada plano en segundos; null = conservar las tomas enteras. */
  shotLength: number | null;
  /** Variación cíclica de esa duración, para que el ritmo no sea un metrónomo. */
  rhythm: number[];
  /** Movimiento ideal (0 a 1, relativo al propio archivo). */
  idealMotion: number;
  weights: { motion: number; sharpness: number };
  /** Coloca el mejor plano al principio. */
  opensWithBest: boolean;
  /** Pista que se propone al empezar. */
  music: string | null;
  /** Lo demás que trae puesto. Todo se puede cambiar después. */
  defaults: Partial<Pick<EditSettings, 'format' | 'targetDuration' | 'order' | 'transition' | 'transitions' | 'beat' | 'ramps' | 'arc' | 'fit' | 'silences' | 'sourceVolume' | 'subject'>>;
  look: LookId;
  effects?: Partial<EffectSettings>;
  design?: Partial<SoundDesign>;
}

export const STYLES: Record<StyleId, StyleProfile> = {
  cinematic: {
    id: 'cinematic',
    name: 'Cine',
    promise: 'Planos largos, barras y sonido de película',
    summary: 'Planos largos, movimiento suave y mucha nitidez.',
    shotLength: 3.4,
    rhythm: [1.25, 0.9, 1.1, 0.75],
    idealMotion: 0.4,
    weights: { motion: 0.4, sharpness: 0.6 },
    opensWithBest: false,
    music: 'horizonte',
    look: 'cinema',
    effects: { frame: 'bars', glow: 0.25 },
    design: { moves: true, hits: true, rise: true },
    defaults: { format: '16:9', targetDuration: 30, order: 'story', transition: 'dissolve' },
  },
  travel: {
    id: 'travel',
    name: 'Viajes',
    promise: 'El viaje entero, en el orden en que pasó',
    summary: 'Ritmo medio, en el orden en que lo grabaste.',
    shotLength: 2.4,
    rhythm: [1.3, 0.8, 0.8, 1.1],
    idealMotion: 0.55,
    weights: { motion: 0.5, sharpness: 0.5 },
    opensWithBest: false,
    music: 'costa',
    look: 'summer',
    design: { moves: true, hits: true },
    defaults: { format: '9:16', targetDuration: 30, order: 'date', transition: 'mixed' },
  },
  vlog: {
    id: 'vlog',
    name: 'Día a día',
    promise: 'Tu día contado con calma y con tu voz',
    summary: 'Cercano y en orden. Deja sitio a tu voz.',
    shotLength: 2.8,
    rhythm: [1.2, 0.8, 1, 1.1, 0.9],
    idealMotion: 0.45,
    weights: { motion: 0.4, sharpness: 0.6 },
    opensWithBest: false,
    music: 'domingo',
    look: 'pastel',
    design: { moves: true },
    defaults: { format: '9:16', targetDuration: 60, order: 'date', transition: 'slide', sourceVolume: 0.9 },
  },
  social: {
    id: 'social',
    name: 'Redes',
    promise: 'Engancha en el primer segundo',
    summary: 'Cortes rápidos. Abre con el plano de más acción.',
    shotLength: 1.3,
    rhythm: [1.2, 0.8, 0.8, 1.2, 0.7, 1.3],
    idealMotion: 0.95,
    weights: { motion: 0.75, sharpness: 0.25 },
    opensWithBest: true,
    music: 'pulso',
    look: 'fresh',
    effects: { pulse: 0.5 },
    design: { moves: true, hits: true },
    defaults: { format: '9:16', targetDuration: 15, order: 'story', transition: 'mixed', beat: 'beat', sourceVolume: 0.4 },
  },
  sport: {
    id: 'sport',
    name: 'Deporte',
    promise: 'Cámara lenta justo en la jugada',
    summary: 'Busca la acción y la frena en el momento clave.',
    shotLength: 1.7,
    rhythm: [1.3, 0.7, 0.9, 1.4, 0.7],
    idealMotion: 1,
    weights: { motion: 0.85, sharpness: 0.15 },
    opensWithBest: true,
    music: 'asfalto',
    look: 'blockbuster',
    effects: { shake: 0.25 },
    design: { moves: true, hits: true, rise: true },
    defaults: { format: '9:16', targetDuration: 30, order: 'story', transition: 'whip', beat: 'beat', ramps: true, sourceVolume: 0.7 },
  },
  event: {
    id: 'event',
    name: 'Fiestas y bodas',
    promise: 'La fiesta, de los preparativos al baile',
    summary: 'Gente, luces y música, en orden.',
    shotLength: 2.2,
    rhythm: [1.2, 0.9, 0.8, 1.1],
    idealMotion: 0.6,
    weights: { motion: 0.55, sharpness: 0.45 },
    opensWithBest: false,
    music: 'verbena',
    look: 'golden',
    effects: { glow: 0.35, atmosphere: 'bokeh', atmosphereAmount: 0.4 },
    design: { moves: true, hits: true },
    defaults: { format: '9:16', targetDuration: 60, order: 'date', transition: 'leak', subject: 'person' },
  },
  memories: {
    id: 'memories',
    name: 'Recuerdos',
    promise: 'Fotos y vídeos con aire de álbum',
    summary: 'Lento y cálido, con fotos y vídeos.',
    shotLength: 3.2,
    rhythm: [1.1, 0.9, 1],
    idealMotion: 0.25,
    weights: { motion: 0.45, sharpness: 0.55 },
    opensWithBest: false,
    music: 'carta',
    look: 'film',
    effects: { film: 0.4, leak: 0.25 },
    design: { hits: false },
    defaults: { format: '4:5', targetDuration: 60, order: 'date', transition: 'dissolve', transitions: 'strong', fit: 'blur', subject: 'person' },
  },
  food: {
    id: 'food',
    name: 'Comida',
    promise: 'Detalles que dan hambre',
    summary: 'Primeros planos nítidos y cortes al ritmo.',
    shotLength: 1.8,
    rhythm: [1.2, 0.8, 1, 0.8],
    idealMotion: 0.35,
    weights: { motion: 0.25, sharpness: 0.75 },
    opensWithBest: true,
    music: 'mercado',
    look: 'fresh',
    design: { moves: true },
    defaults: { format: '9:16', targetDuration: 30, order: 'story', transition: 'zoom', subject: 'food' },
  },
  product: {
    id: 'product',
    name: 'Producto',
    promise: 'Tu producto como en un anuncio',
    summary: 'Limpio y preciso, con todo el detalle.',
    shotLength: 2,
    rhythm: [1.3, 0.7, 1, 1],
    idealMotion: 0.3,
    weights: { motion: 0.25, sharpness: 0.75 },
    opensWithBest: true,
    music: 'cristal',
    look: 'natural',
    design: { moves: true, hits: true },
    defaults: { format: '9:16', targetDuration: 15, order: 'story', transition: 'blur', sourceVolume: 0.2, ramps: true },
  },
  podcast: {
    id: 'podcast',
    name: 'Entrevista',
    promise: 'Sin pausas y sin cortar a quien habla',
    summary: 'Tomas enteras y en orden, sin cortar a quien habla.',
    shotLength: null,
    rhythm: [1],
    idealMotion: 0.2,
    weights: { motion: 0.2, sharpness: 0.8 },
    opensWithBest: false,
    music: null,
    look: 'natural',
    defaults: { format: '16:9', targetDuration: null, order: 'date', transitions: 'none', silences: true, sourceVolume: 1, subject: 'person', arc: false },
  },
};

export const STYLE_ORDER: StyleId[] = ['cinematic', 'travel', 'vlog', 'social', 'sport', 'event', 'memories', 'food', 'product', 'podcast'];

/** Segundos de fundido a negro a cada lado de un corte. */
export const FADE_SECONDS: Record<TransitionLevel, number> = { none: 0, soft: 0.18, strong: 0.45 };

interface TransitionInfo {
  name: string;
  summary: string;
  seconds: Record<TransitionLevel, number>;
  /** También mueve o tapa el final del plano que se va. */
  bothSides: boolean;
  /** Se ven los dos planos a la vez. */
  overlaps?: boolean;
}

export const TRANSITIONS: Record<TransitionKind, TransitionInfo> = {
  black: { name: 'Negro', summary: 'Se apaga y vuelve', seconds: FADE_SECONDS, bothSides: true },
  dissolve: { name: 'Encadenado', summary: 'Un plano se funde en el siguiente', seconds: { none: 0, soft: 0.35, strong: 0.8 }, bothSides: false, overlaps: true },
  slide: { name: 'Empuje', summary: 'El nuevo echa al anterior', seconds: { none: 0, soft: 0.32, strong: 0.5 }, bothSides: false, overlaps: true },
  whip: { name: 'Barrido', summary: 'Un giro rápido de cámara', seconds: { none: 0, soft: 0.2, strong: 0.32 }, bothSides: true },
  zoom: { name: 'Zoom', summary: 'Acelera hacia dentro del siguiente', seconds: { none: 0, soft: 0.22, strong: 0.4 }, bothSides: true },
  spin: { name: 'Giro', summary: 'La imagen rota y se asienta', seconds: { none: 0, soft: 0.22, strong: 0.36 }, bothSides: true },
  blur: { name: 'Desenfoque', summary: 'Pierde el foco y lo recupera', seconds: { none: 0, soft: 0.25, strong: 0.45 }, bothSides: true },
  flash: { name: 'Destello', summary: 'Un golpe de luz en el corte', seconds: { none: 0, soft: 0.22, strong: 0.45 }, bothSides: false },
  leak: { name: 'Quemado', summary: 'Una fuga de luz tapa el corte', seconds: { none: 0, soft: 0.35, strong: 0.6 }, bothSides: true },
  glitch: { name: 'Interferencia', summary: 'La señal se rompe un instante', seconds: { none: 0, soft: 0.16, strong: 0.26 }, bothSides: true },
};

export const TRANSITION_ORDER: TransitionKind[] = ['dissolve', 'slide', 'whip', 'zoom', 'spin', 'blur', 'flash', 'leak', 'glitch', 'black'];

export const transitionName = (kind: TransitionChoice) => (kind === 'mixed' ? 'Variadas' : TRANSITIONS[kind].name);

export const TRANSITION_NAMES: Record<TransitionLevel, string> = {
  none: 'Corte',
  soft: 'Suave',
  strong: 'Marcada',
};

export const DURATIONS: { value: number | null; label: string }[] = [
  { value: 15, label: '15 s' },
  { value: 30, label: '30 s' },
  { value: 60, label: '1 min' },
  { value: 90, label: '1:30' },
  { value: null, label: 'Todo' },
];

type Start = Partial<EditSettings> & Pick<EditSettings, 'style'>;

/** Ajustes de partida de un estilo. Lo que se pase en `over` manda sobre lo que trae el estilo. */
export function makeSettings(over: Start): EditSettings {
  const { defaults, music, look, effects, design } = STYLES[over.style];
  const targetDuration = over.targetDuration !== undefined ? over.targetDuration : defaults.targetDuration !== undefined ? defaults.targetDuration : 30;
  return {
    format: '9:16',
    transitions: 'soft',
    transition: 'black',
    pace: 1,
    priority: 'style',
    subject: 'any',
    order: 'date',
    arc: true,
    ramps: false,
    autoStyle: false,
    variety: true,
    steady: true,
    silences: false,
    silenceGap: 0.8,
    reframe: 'smart',
    fit: 'fill',
    photoMotion: true,
    seed: 0,
    music: music ? chooseTrack(music, targetDuration) : null,
    beat: 'bar',
    duck: true,
    sourceVolume: 0.6,
    design: { ...NO_DESIGN, ...design },
    color: { ...DEFAULT_COLOR, look, match: 0.5 },
    effects: { ...NO_EFFECTS, ...effects },
    title: null,
    captions: null,
    voice: [],
    overlays: [],
    ...defaults,
    ...over,
    targetDuration,
  };
}

/** Deja solo lo que sabe hacer un motor sin música, color, efectos ni encuadre. */
export function basicOnly(settings: EditSettings): EditSettings {
  return {
    ...settings,
    music: null,
    transition: 'black',
    color: DEFAULT_COLOR,
    effects: NO_EFFECTS,
    design: NO_DESIGN,
    overlays: [],
    captions: null,
    voice: [],
    ramps: false,
    title: null,
    sourceVolume: 1,
    reframe: 'center',
    fit: 'fill',
    photoMotion: false,
    silences: false,
  };
}

/** Completa los proyectos guardados con una versión anterior sin cambiar cómo sonaban ni se veían. */
export function upgradeSettings(saved: Partial<EditSettings> & Pick<EditSettings, 'style' | 'format'>): EditSettings {
  const { style } = saved;
  // Primera versión: sin música ni mezcla.
  const quiet = saved.sourceVolume === undefined ? { music: null, sourceVolume: 1, silences: false, beat: style === 'social' ? 'beat' : 'bar' } : {};
  // Segunda: sin efectos, capas, diseño de sonido ni estructura.
  const plain =
    saved.effects === undefined
      ? { effects: NO_EFFECTS, design: NO_DESIGN, overlays: [], arc: false, ramps: false, order: 'date', fit: 'fill', transition: 'black', transitions: 'soft', subject: 'any', targetDuration: 30 }
      : {};
  const full = makeSettings({ ...plain, ...quiet, ...saved } as Start);
  return {
    ...full,
    color: { ...DEFAULT_COLOR, ...saved.color },
    effects: { ...NO_EFFECTS, ...full.effects },
    design: { ...NO_DESIGN, ...full.design },
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Lo que depende del estilo y por tanto se cambia con él. */
const STYLE_KEYS = ['beat', 'silences', 'sourceVolume', 'order', 'arc', 'ramps', 'fit', 'subject', 'transition', 'transitions', 'effects', 'design'] as const;

/** Al cambiar de estilo se cambia lo que venía del anterior, pero no lo que ha tocado el usuario. */
export function changeStyle(settings: EditSettings, style: StyleId): EditSettings {
  const { format, targetDuration } = settings;
  const before = makeSettings({ style: settings.style, format, targetDuration });
  const after = makeSettings({ style, format, targetDuration });
  const next = { ...settings, style };
  if ((settings.music?.track ?? null) === (before.music?.track ?? null) && !settings.music?.ref) next.music = after.music;
  // La LUT de Log depende de cómo se grabó, no del estilo: ni cuenta como un cambio ni se pierde.
  const { log, ...color } = settings.color;
  if (same(color, before.color)) next.color = { ...after.color, ...(log === undefined ? null : { log }) };
  for (const key of STYLE_KEYS) {
    if (same(settings[key], before[key])) Object.assign(next, { [key]: after[key] });
  }
  return next;
}

/** La música incluida se recoloca para que su arranque caiga donde toca con la nueva duración. */
export function changeDuration(settings: EditSettings, targetDuration: number | null): EditSettings {
  const { music } = settings;
  return { ...settings, targetDuration, music: music?.track ? chooseTrack(music.track, targetDuration, music.volume) : music };
}
