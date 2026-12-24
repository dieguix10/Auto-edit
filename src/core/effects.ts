import type { AmbienceId, AtmosphereId, ClipEffect, EffectSettings, FrameId, Ramp, SfxId, ShapeId, SoundDesign, TextAnim, TitleStyle } from './types';

/** Catálogo de lo que se puede poner encima de un montaje. Los nombres se escriben aquí una sola vez. */

export const NO_EFFECTS: EffectSettings = {
  glow: 0,
  leak: 0,
  film: 0,
  vhs: 0,
  prism: 0,
  shake: 0,
  pulse: 0,
  atmosphere: null,
  atmosphereAmount: 0.6,
  frame: null,
};

export const NO_DESIGN: SoundDesign = { level: 0.7, moves: false, hits: false, rise: false, ambience: null, ambienceLevel: 0.35 };

/** Efectos que se regulan de 0 a 1. */
export type AmountId = 'glow' | 'leak' | 'film' | 'vhs' | 'prism' | 'shake' | 'pulse';

export const AMOUNTS: Record<AmountId, { name: string; summary: string }> = {
  glow: { name: 'Brillo suave', summary: 'Las luces se derraman' },
  leak: { name: 'Fugas de luz', summary: 'Reflejos cálidos en los bordes' },
  film: { name: 'Película', summary: 'Motas, rayas y vaivén' },
  vhs: { name: 'Cinta VHS', summary: 'Líneas y color corrido' },
  prism: { name: 'Prisma', summary: 'Separa los colores en los bordes' },
  shake: { name: 'Cámara en mano', summary: 'Un movimiento leve y constante' },
  pulse: { name: 'Latido', summary: 'La imagen respira con la música' },
};
export const AMOUNT_ORDER: AmountId[] = ['glow', 'leak', 'film', 'vhs', 'prism', 'shake', 'pulse'];

export const ATMOSPHERES: Record<AtmosphereId, string> = {
  bokeh: 'Luces',
  dust: 'Polvo',
  snow: 'Nieve',
  rain: 'Lluvia',
  confetti: 'Confeti',
  embers: 'Chispas',
  petals: 'Pétalos',
  stars: 'Destellos',
};
export const ATMOSPHERE_ORDER: AtmosphereId[] = ['bokeh', 'dust', 'stars', 'snow', 'rain', 'petals', 'confetti', 'embers'];

export const FRAMES: Record<FrameId, string> = {
  bars: 'Barras',
  instant: 'Instantánea',
  viewfinder: 'Visor',
  film: 'Carrete',
  line: 'Línea',
  round: 'Redondeado',
  date: 'Fecha',
};
export const FRAME_ORDER: FrameId[] = ['bars', 'instant', 'viewfinder', 'film', 'line', 'round', 'date'];

export const CLIP_EFFECTS: Record<ClipEffect, string> = {
  punch: 'Golpe de zoom',
  shake: 'Vibración',
  glitch: 'Interferencia',
  glow: 'Resplandor',
  dream: 'Sueño',
  mono: 'Blanco y negro',
  mirror: 'Espejo',
};
export const CLIP_EFFECT_ORDER: ClipEffect[] = ['punch', 'shake', 'glitch', 'glow', 'dream', 'mono', 'mirror'];

export const RAMPS: Record<Ramp, string> = { hit: 'Lento en el centro', in: 'Acelera', out: 'Frena' };
export const RAMP_ORDER: Ramp[] = ['hit', 'in', 'out'];

export const SOUNDS: Record<SfxId, string> = {
  whoosh: 'Barrido',
  swish: 'Roce',
  impact: 'Golpe',
  boom: 'Grave profundo',
  riser: 'Subida',
  reverse: 'Al revés',
  shutter: 'Obturador',
  glitch: 'Interferencia',
  pop: 'Pop',
  sparkle: 'Brillo',
};
export const SOUND_ORDER: SfxId[] = ['whoosh', 'swish', 'impact', 'boom', 'riser', 'reverse', 'shutter', 'glitch', 'pop', 'sparkle'];

export const AMBIENCES: Record<AmbienceId, string> = { rain: 'Lluvia', sea: 'Mar', wind: 'Viento', fire: 'Hoguera', night: 'Grillos', vinyl: 'Vinilo' };
export const AMBIENCE_ORDER: AmbienceId[] = ['rain', 'sea', 'wind', 'fire', 'night', 'vinyl'];

export const TITLE_STYLES: Record<TitleStyle, string> = {
  clean: 'Limpio',
  cinema: 'Cine',
  bold: 'Fuerte',
  serif: 'Elegante',
  poster: 'Cartel',
  hand: 'A mano',
  mono: 'Máquina',
  box: 'Etiqueta',
  outline: 'Contorno',
  neon: 'Neón',
};
export const TITLE_ORDER: TitleStyle[] = ['clean', 'serif', 'poster', 'cinema', 'hand', 'bold', 'mono', 'box', 'outline', 'neon'];

export const TEXT_ANIMS: Record<TextAnim, string> = { fade: 'Aparece', rise: 'Sube', pop: 'Salta', type: 'Se escribe', spread: 'Se abre' };
export const TEXT_ANIM_ORDER: TextAnim[] = ['fade', 'rise', 'pop', 'type', 'spread'];

export const SHAPES: Record<ShapeId, string> = { arrow: 'Flecha', circle: 'Círculo', underline: 'Subrayado', burst: 'Énfasis', heart: 'Corazón', star: 'Estrella' };
export const SHAPE_ORDER: ShapeId[] = ['arrow', 'circle', 'underline', 'burst', 'heart', 'star'];

/** Colores de texto. Pocos y que funcionan sobre cualquier imagen. */
export const INK_OPTIONS = [
  { value: '#FFFFFF', name: 'Blanco' },
  { value: '#0B0B0C', name: 'Negro' },
  { value: '#FFD84D', name: 'Amarillo' },
  { value: '#FF5A4E', name: 'Rojo' },
  { value: '#FF8FB8', name: 'Rosa' },
  { value: '#7BE0A4', name: 'Verde' },
  { value: '#6FB6FF', name: 'Azul' },
].map((ink) => ({ ...ink, color: ink.value }));

export function hasEffects(e: EffectSettings): boolean {
  return AMOUNT_ORDER.some((id) => e[id] > 0) || e.atmosphere != null || e.frame != null;
}

export function hasDesign(d: SoundDesign): boolean {
  return d.moves || d.hits || d.rise || d.ambience != null;
}
