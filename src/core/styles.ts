import { DEFAULT_COLOR } from './color';
import { chooseTrack } from './music';
import type { EditSettings, LookId, StyleId, TransitionKind, TransitionLevel } from './types';

export interface StyleProfile {
  id: StyleId;
  name: string;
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
}

export const STYLES: Record<StyleId, StyleProfile> = {
  cinematic: {
    id: 'cinematic',
    name: 'Cinematográfico',
    summary: 'Planos largos, movimiento suave y mucha nitidez.',
    shotLength: 3.6,
    rhythm: [1.25, 0.9, 1.1, 0.75],
    idealMotion: 0.4,
    weights: { motion: 0.4, sharpness: 0.6 },
    opensWithBest: false,
    music: 'horizonte',
  },
  travel: {
    id: 'travel',
    name: 'Viajes',
    summary: 'Ritmo medio, en el orden en que lo grabaste.',
    shotLength: 2.4,
    rhythm: [1.3, 0.8, 0.8, 1.1],
    idealMotion: 0.55,
    weights: { motion: 0.5, sharpness: 0.5 },
    opensWithBest: false,
    music: 'costa',
  },
  social: {
    id: 'social',
    name: 'Redes sociales',
    summary: 'Cortes rápidos. Abre con el plano de más acción.',
    shotLength: 1.3,
    rhythm: [1.2, 0.8, 0.8, 1.2, 0.7, 1.3],
    idealMotion: 0.95,
    weights: { motion: 0.75, sharpness: 0.25 },
    opensWithBest: true,
    music: 'pulso',
  },
  podcast: {
    id: 'podcast',
    name: 'Podcast',
    summary: 'Tomas enteras y en orden, sin cortar a quien habla.',
    shotLength: null,
    rhythm: [1],
    idealMotion: 0.2,
    weights: { motion: 0.2, sharpness: 0.8 },
    opensWithBest: false,
    music: null,
  },
};

export const STYLE_ORDER: StyleId[] = ['cinematic', 'travel', 'social', 'podcast'];

/** Segundos de fundido a negro a cada lado de un corte. */
export const FADE_SECONDS: Record<TransitionLevel, number> = { none: 0, soft: 0.18, strong: 0.45 };

export const TRANSITIONS: Record<TransitionKind, { name: string; summary: string; seconds: Record<TransitionLevel, number> }> = {
  black: { name: 'Negro', summary: 'Se apaga y vuelve', seconds: FADE_SECONDS },
  dissolve: { name: 'Encadenado', summary: 'Un plano se funde en el siguiente', seconds: { none: 0, soft: 0.35, strong: 0.8 } },
  flash: { name: 'Destello', summary: 'Un golpe de luz en el corte', seconds: { none: 0, soft: 0.22, strong: 0.45 } },
  zoom: { name: 'Zoom', summary: 'Acelera hacia dentro del siguiente', seconds: { none: 0, soft: 0.22, strong: 0.4 } },
};

export const TRANSITION_ORDER: TransitionKind[] = ['black', 'dissolve', 'flash', 'zoom'];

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

/** Ajustes de partida de un estilo. */
export function makeSettings(over: Partial<EditSettings> & Pick<EditSettings, 'style' | 'format'>): EditSettings {
  const style = STYLES[over.style];
  const targetDuration = over.targetDuration === undefined ? 30 : over.targetDuration;
  return {
    transitions: 'soft',
    transition: 'black',
    pace: 1,
    priority: 'style',
    subject: 'any',
    order: 'date',
    variety: true,
    steady: true,
    silences: over.style === 'podcast',
    silenceGap: 0.8,
    reframe: 'smart',
    photoMotion: true,
    seed: 0,
    music: style.music ? chooseTrack(style.music, targetDuration) : null,
    beat: over.style === 'social' ? 'beat' : 'bar',
    duck: true,
    sourceVolume: over.style === 'podcast' ? 1 : 0.6,
    color: DEFAULT_COLOR,
    title: null,
    ...over,
    targetDuration,
  };
}

/** Deja solo lo que sabe hacer un motor sin música, color ni encuadre. */
export function basicOnly(settings: EditSettings): EditSettings {
  return { ...settings, music: null, transition: 'black', color: DEFAULT_COLOR, title: null, sourceVolume: 1, reframe: 'center', photoMotion: false, silences: false };
}

/** Completa los proyectos guardados con una versión anterior sin cambiar cómo sonaban ni se veían. */
export function upgradeSettings(saved: Partial<EditSettings> & Pick<EditSettings, 'style' | 'format'>): EditSettings {
  const quiet = saved.sourceVolume === undefined ? { music: null, sourceVolume: 1, silences: false } : {};
  const full = makeSettings({ ...quiet, ...saved });
  return { ...full, color: { ...DEFAULT_COLOR, ...saved.color } };
}

/** Al cambiar de estilo se cambia lo que venía del anterior, pero no lo que ha tocado el usuario. */
export function changeStyle(settings: EditSettings, style: StyleId): EditSettings {
  const before = makeSettings({ style: settings.style, format: settings.format, targetDuration: settings.targetDuration });
  const after = makeSettings({ style, format: settings.format, targetDuration: settings.targetDuration });
  const next = { ...settings, style };
  if ((settings.music?.track ?? null) === (before.music?.track ?? null) && !settings.music?.ref) next.music = after.music;
  for (const key of ['beat', 'silences', 'sourceVolume'] as const) {
    if (settings[key] === before[key]) Object.assign(next, { [key]: after[key] });
  }
  return next;
}

/** La música incluida se recoloca para que su arranque caiga donde toca con la nueva duración. */
export function changeDuration(settings: EditSettings, targetDuration: number | null): EditSettings {
  const { music } = settings;
  return { ...settings, targetDuration, music: music?.track ? chooseTrack(music.track, targetDuration, music.volume) : music };
}

export interface Template {
  id: string;
  name: string;
  summary: string;
  settings: EditSettings;
}

const template = (
  id: string,
  name: string,
  summary: string,
  over: Partial<Omit<EditSettings, 'music' | 'color'>> & Pick<EditSettings, 'style' | 'format' | 'targetDuration'>,
  track: string | null,
  look: LookId,
): Template => ({
  id,
  name,
  summary,
  settings: makeSettings({
    ...over,
    music: track ? chooseTrack(track, over.targetDuration) : null,
    color: { ...DEFAULT_COLOR, look },
  }),
});

/** Una plantilla es solo una combinación guardada de ajustes: no descarga ni oculta nada. */
export const TEMPLATES: Template[] = [
  template('car-film', 'Coche en carretera', 'Planos largos, color de cine', { style: 'cinematic', format: '16:9', targetDuration: 30, subject: 'vehicle', transition: 'dissolve' }, 'horizonte', 'cinema'),
  template('car-night', 'Nocturno', 'Luces, synthwave y destellos', { style: 'cinematic', format: '9:16', targetDuration: 30, subject: 'vehicle', transition: 'flash', pace: 1.4, beat: 'beat' }, 'medianoche', 'night'),
  template('car-detail', 'Detalles del coche', 'Cortes secos al golpe', { style: 'social', format: '9:16', targetDuration: 15, subject: 'vehicle', priority: 'detail', transitions: 'none' }, 'asfalto', 'chrome'),
  template('drift', 'Pura acción', 'Muy rápido, con zoom', { style: 'social', format: '9:16', targetDuration: 15, priority: 'action', transition: 'zoom', transitions: 'strong', steady: false, pace: 1.2 }, 'deriva', 'neon'),
  template('trip', 'Diario de viaje', 'Un minuto en orden', { style: 'travel', format: '16:9', targetDuration: 60 }, 'costa', 'golden'),
  template('reel', 'Reel de viaje', 'Treinta segundos con ritmo', { style: 'travel', format: '9:16', targetDuration: 30, transition: 'zoom', beat: 'beat' }, 'pulso', 'natural'),
  template('teaser', 'Teaser épico', 'Crece hasta el final', { style: 'cinematic', format: '16:9', targetDuration: 30, transitions: 'strong', order: 'mixed' }, 'cumbre', 'cinema'),
  template('memories', 'Recuerdos', 'Película antigua y calma', { style: 'travel', format: '4:5', targetDuration: 30, priority: 'calm', subject: 'person', transition: 'dissolve', transitions: 'strong' }, 'domingo', 'film'),
  template('interview', 'Entrevista', 'Sin pausas, sin música', { style: 'podcast', format: '16:9', targetDuration: null, transitions: 'none' }, null, 'natural'),
];
