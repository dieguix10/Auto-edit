import { DEFAULT_COLOR } from './color';
import { NO_DESIGN, NO_EFFECTS } from './effects';
import { chooseTrack } from './music';
import { makeSettings } from './styles';
import type { ArtId, ColorSettings, EditSettings, EffectSettings, LookId, SoundDesign, TitleSettings } from './types';

export type CategoryId = 'cine' | 'viajes' | 'redes' | 'personas' | 'accion' | 'negocio';

export const CATEGORIES: { id: CategoryId; name: string }[] = [
  { id: 'cine', name: 'Cine' },
  { id: 'viajes', name: 'Viajes' },
  { id: 'redes', name: 'Redes' },
  { id: 'personas', name: 'Personas' },
  { id: 'accion', name: 'Acción' },
  { id: 'negocio', name: 'Negocio' },
];

export interface Template {
  id: string;
  name: string;
  summary: string;
  category: CategoryId;
  /** Foto de portada. */
  art: ArtId;
  settings: EditSettings;
}

type Over = Partial<Omit<EditSettings, 'music' | 'color' | 'effects' | 'design' | 'title'>> & Pick<EditSettings, 'style' | 'format' | 'targetDuration'>;

interface Extras {
  track: string | null;
  look: LookId;
  color?: Partial<ColorSettings>;
  effects?: Partial<EffectSettings>;
  design?: Partial<SoundDesign>;
  title?: Partial<TitleSettings>;
  /** Foto, si la de su estilo no es la que mejor lo cuenta. */
  art?: ArtId;
}

const template = (id: string, name: string, summary: string, category: CategoryId, over: Over, { track, look, color, effects, design, title, art }: Extras): Template => ({
  id,
  name,
  summary,
  category,
  art: art ?? over.style,
  settings: makeSettings({
    ...over,
    music: track ? chooseTrack(track, over.targetDuration) : null,
    color: { ...DEFAULT_COLOR, look, match: 0.5, ...color },
    effects: { ...NO_EFFECTS, ...effects },
    design: { ...NO_DESIGN, ...design },
    // El texto lo pone quien edita; la plantilla solo trae la letra elegida.
    title: title ? { text: '', style: 'clean', place: 'center', seconds: 2.5, anim: 'fade', color: '#FFFFFF', ...title } : null,
  }),
});

const FULL: Partial<SoundDesign> = { moves: true, hits: true, rise: true };
const LIGHT: Partial<SoundDesign> = { moves: true };

/** Una plantilla es solo una combinación guardada de ajustes: no descarga ni oculta nada. */
export const TEMPLATES: Template[] = [
  template('teaser', 'Tráiler', 'Crece hasta el golpe final', 'cine', { style: 'cinematic', format: '16:9', targetDuration: 30, transition: 'mixed', transitions: 'strong', order: 'story' }, { track: 'cumbre', look: 'blockbuster', effects: { frame: 'bars', glow: 0.3 }, design: FULL, title: { style: 'cinema', anim: 'spread' }, art: 'canyon' }),
  template('short-film', 'Corto en silencio', 'Planos largos y aire', 'cine', { style: 'cinematic', format: '16:9', targetDuration: 60, transition: 'dissolve', transitions: 'strong', pace: 0.7, priority: 'calm' }, { track: 'carta', look: 'moody', effects: { frame: 'bars', film: 0.25 }, design: { ambience: 'wind', ambienceLevel: 0.25 }, title: { style: 'serif' }, art: 'lake' }),
  template('noir', 'Cine negro', 'Blanco y negro con grano', 'cine', { style: 'cinematic', format: '16:9', targetDuration: 30, transition: 'black', transitions: 'strong' }, { track: 'horizonte', look: 'noir', effects: { frame: 'bars', film: 0.5 }, design: { ...FULL, ambience: 'rain', ambienceLevel: 0.3 }, title: { style: 'cinema', anim: 'type' }, art: 'trumpet' }),
  template('one-color', 'Un solo color', 'Todo gris menos el rojo', 'cine', { style: 'cinematic', format: '9:16', targetDuration: 15, transition: 'flash' }, { track: 'medianoche', look: 'natural', color: { keep: 0 }, design: FULL, art: 'autumn' }),
  template('trip', 'Diario de viaje', 'Un minuto en orden', 'viajes', { style: 'travel', format: '16:9', targetDuration: 60, transition: 'dissolve' }, { track: 'costa', look: 'golden', design: LIGHT, title: { style: 'hand', place: 'bottom' } }),
  template('reel', 'Reel de viaje', 'Treinta segundos con ritmo', 'viajes', { style: 'travel', format: '9:16', targetDuration: 30, transition: 'whip', beat: 'beat', order: 'story' }, { track: 'pulso', look: 'summer', effects: { pulse: 0.4 }, design: FULL, title: { style: 'poster', anim: 'pop' }, art: 'sail' }),
  template('postcard', 'Postal', 'Marco de foto y luz cálida', 'viajes', { style: 'travel', format: '4:5', targetDuration: 30, transition: 'slide' }, { track: 'mercado', look: 'seventies', effects: { frame: 'instant', leak: 0.35 }, design: { moves: true, ambience: 'sea', ambienceLevel: 0.25 }, art: 'rome' }),
  template('hook', 'Gancho de 15 s', 'Lo mejor, al principio', 'redes', { style: 'social', format: '9:16', targetDuration: 15, transition: 'mixed', beat: 'beat' }, { track: 'pulso', look: 'fresh', effects: { pulse: 0.6 }, design: FULL, title: { style: 'box', anim: 'pop', seconds: 2 } }),
  template('grwm', 'Mi rutina', 'Suave, con tu voz', 'redes', { style: 'vlog', format: '9:16', targetDuration: 60, transition: 'slide' }, { track: 'domingo', look: 'pastel', effects: { glow: 0.3 }, design: LIGHT, title: { style: 'hand', anim: 'type' } }),
  template('camcorder', 'Cámara casera', 'Cinta de los noventa', 'redes', { style: 'vlog', format: '4:5', targetDuration: 30, transition: 'glitch' }, { track: 'medianoche', look: 'seventies', effects: { vhs: 0.7, frame: 'viewfinder' }, design: LIGHT, title: { style: 'mono', place: 'bottom' }, art: 'house' }),
  template('wedding', 'Boda', 'Luz suave y música íntima', 'personas', { style: 'event', format: '16:9', targetDuration: 90, transition: 'dissolve', transitions: 'strong', priority: 'calm', subject: 'person' }, { track: 'carta', look: 'golden', effects: { glow: 0.45, atmosphere: 'bokeh', atmosphereAmount: 0.35 }, title: { style: 'serif', seconds: 4 } }),
  template('party', 'Fiesta', 'Confeti, luces y baile', 'personas', { style: 'event', format: '9:16', targetDuration: 30, transition: 'mixed', beat: 'beat', subject: 'person' }, { track: 'verbena', look: 'neon', effects: { pulse: 0.7, atmosphere: 'confetti', atmosphereAmount: 0.5 }, design: FULL, title: { style: 'neon', anim: 'pop' }, art: 'city' }),
  template('memories', 'Álbum familiar', 'Fotos y vídeos, como antes', 'personas', { style: 'memories', format: '4:5', targetDuration: 60, transition: 'dissolve', transitions: 'strong', fit: 'blur', subject: 'person' }, { track: 'domingo', look: 'film', effects: { film: 0.5, leak: 0.3 }, design: { ambience: 'vinyl', ambienceLevel: 0.3 }, title: { style: 'hand' } }),
  template('pets', 'Mi mascota', 'Siempre en el encuadre', 'personas', { style: 'vlog', format: '9:16', targetDuration: 15, transition: 'slide', subject: 'animal', order: 'story' }, { track: 'mercado', look: 'summer', design: LIGHT, title: { style: 'hand', anim: 'pop' }, art: 'pets' }),
  template('highlights', 'Mejores jugadas', 'Cámara lenta en el momento', 'accion', { style: 'sport', format: '9:16', targetDuration: 30, transition: 'whip', beat: 'beat', ramps: true }, { track: 'asfalto', look: 'blockbuster', effects: { shake: 0.3 }, design: FULL, title: { style: 'poster', anim: 'pop' }, art: 'court' }),
  template('drift', 'Pura adrenalina', 'Muy rápido, con zoom', 'accion', { style: 'sport', format: '9:16', targetDuration: 15, priority: 'action', transition: 'zoom', transitions: 'strong', steady: false, pace: 1.2 }, { track: 'deriva', look: 'neon', effects: { prism: 0.4, shake: 0.5 }, design: FULL }),
  template('road', 'Sobre ruedas', 'Coches, motos y bicis', 'accion', { style: 'cinematic', format: '16:9', targetDuration: 30, subject: 'vehicle', transition: 'whip' }, { track: 'medianoche', look: 'night', effects: { frame: 'bars' }, design: FULL, art: 'car' }),
  template('ad', 'Anuncio de producto', 'Limpio y directo', 'negocio', { style: 'product', format: '9:16', targetDuration: 15, transition: 'blur', ramps: true }, { track: 'cristal', look: 'natural', color: { detail: 0.4 }, design: FULL, title: { style: 'clean', anim: 'rise' } }),
  template('menu', 'Plato del día', 'Primeros planos al ritmo', 'negocio', { style: 'food', format: '9:16', targetDuration: 15, transition: 'zoom', subject: 'food' }, { track: 'mercado', look: 'fresh', color: { detail: 0.35 }, design: LIGHT, title: { style: 'serif', anim: 'rise' } }),
  template('interview', 'Entrevista', 'Sin pausas, sin música', 'negocio', { style: 'podcast', format: '16:9', targetDuration: null, transitions: 'none', silences: true }, { track: null, look: 'natural' }),
];

/** Una de cada categoría, para que la portada enseñe variedad y no las primeras de la lista. */
export const FEATURED = ['reel', 'wedding', 'noir', 'memories', 'camcorder', 'highlights', 'one-color', 'ad', 'hook', 'party'].flatMap((id) => TEMPLATES.find((t) => t.id === id) ?? []);

export type StartId = 'auto' | 'talk' | 'photos' | 'manual';

export interface Start {
  id: StartId;
  name: string;
  summary: string;
  /** Qué pedir al elegir archivos. */
  ask: string;
  settings: (format: EditSettings['format']) => EditSettings;
}

/** Otras formas de empezar, cuando lo que se sabe es qué hacer y no qué estilo se quiere. */
export const STARTS: Start[] = [
  {
    id: 'auto',
    name: 'AutoCut decide',
    summary: 'Mira tus tomas y elige el estilo',
    ask: 'Elige vídeos y fotos',
    settings: (format) => ({ ...makeSettings({ style: 'vlog', format, targetDuration: 30 }), autoStyle: true }),
  },
  {
    id: 'talk',
    name: 'Quitar pausas',
    summary: 'Para cuando hablas a cámara',
    ask: 'Elige lo que has grabado',
    settings: (format) => makeSettings({ style: 'podcast', format }),
  },
  {
    id: 'photos',
    name: 'Pase de fotos',
    summary: 'Con música y movimiento',
    ask: 'Elige tus fotos',
    settings: (format) => makeSettings({ style: 'memories', format, order: 'import' }),
  },
  {
    id: 'manual',
    name: 'Montar a mano',
    summary: 'Sin nada automático',
    ask: 'Elige vídeos y fotos',
    settings: (format) =>
      makeSettings({ style: 'vlog', format, targetDuration: null, transitions: 'none', music: null, color: DEFAULT_COLOR, effects: NO_EFFECTS, design: NO_DESIGN, sourceVolume: 1, arc: false }),
  },
];
