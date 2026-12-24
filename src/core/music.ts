import type { EditSettings, MusicChoice } from './types';

export interface Track {
  id: string;
  name: string;
  mood: string;
  bpm: number;
  bars: number;
  /** Compás en el que la pista arranca de verdad. */
  drop: number;
}

/** Pistas propias, generadas por tools/compose_music.py. Todas empiezan en el primer tiempo. */
export const TRACKS: Track[] = [
  { id: 'medianoche', name: 'Medianoche', mood: 'Synthwave nocturno', bpm: 100, bars: 32, drop: 8 },
  { id: 'asfalto', name: 'Martillo', mood: 'Phonk con 808', bpm: 140, bars: 40, drop: 8 },
  { id: 'horizonte', name: 'Horizonte', mood: 'Ambiental y amplio', bpm: 80, bars: 28, drop: 12 },
  { id: 'cumbre', name: 'Cumbre', mood: 'Épico, cuerdas y tambores', bpm: 90, bars: 28, drop: 16 },
  { id: 'costa', name: 'Costa', mood: 'Tropical y luminoso', bpm: 110, bars: 36, drop: 8 },
  { id: 'pulso', name: 'Pulso', mood: 'House directo', bpm: 124, bars: 40, drop: 8 },
  { id: 'deriva', name: 'Deriva', mood: 'Drum and bass', bpm: 172, bars: 48, drop: 8 },
  { id: 'domingo', name: 'Domingo', mood: 'Lo-fi tranquilo', bpm: 82, bars: 28, drop: 4 },
  { id: 'verbena', name: 'Verbena', mood: 'Disco y funk de fiesta', bpm: 118, bars: 40, drop: 8 },
  { id: 'mercado', name: 'Mercado', mood: 'Guitarras y palmas', bpm: 104, bars: 36, drop: 8 },
  { id: 'cristal', name: 'Cristal', mood: 'Limpio y tecnológico', bpm: 112, bars: 36, drop: 8 },
  { id: 'carta', name: 'Carta', mood: 'Piano íntimo', bpm: 72, bars: 26, drop: 8 },
];

const barSeconds = (bpm: number) => 240 / bpm;

export function trackDuration(track: Track): number {
  return track.bars * barSeconds(track.bpm);
}

/** Punto del vídeo, de 0 a 1, en el que conviene que rompa la música. */
export const DROP_AT = 0.42;

/** Prepara una pista para un montaje: empieza antes de su arranque para que el golpe caiga donde toca. */
export function chooseTrack(id: string, target: number | null, volume = 0.8): MusicChoice {
  const track = TRACKS.find((t) => t.id === id);
  if (!track) throw new Error(`Pista desconocida: ${id}`);
  const bar = barSeconds(track.bpm);
  // De dos en dos compases: empezar a mitad de una frase suena a corte.
  const lead = Math.max(2, Math.min(track.drop, Math.round(((target ?? 60) * DROP_AT) / bar / 2) * 2));
  return {
    track: id,
    ref: null,
    name: track.name,
    duration: trackDuration(track),
    bpm: track.bpm,
    offset: 0,
    start: (track.drop - lead) * bar,
    volume,
    drop: track.drop * bar,
  };
}

/** Coloca una canción importada para que su momento fuerte caiga donde toca. Empieza siempre en un compás. */
export function placeDrop(music: MusicChoice, target: number | null): MusicChoice {
  if (music.drop == null || !music.bpm) return music;
  const bar = barSeconds(music.bpm);
  const lead = Math.round(((target ?? 60) * DROP_AT) / bar);
  const start = music.drop - lead * bar;
  return { ...music, start: start >= music.offset ? start : music.offset };
}

/** Segundo del montaje en el que rompe la música, o null si no se sabe o queda fuera. */
export function dropTime(music: MusicChoice | null, total: number): number | null {
  if (music?.drop == null || music.volume <= 0) return null;
  const at = music.drop - music.start;
  return at > total * 0.12 && at < total * 0.85 ? at : null;
}

/** Segundos del montaje en los que cae un pulso (o un compás, si `every` vale 4). */
export function beatTimes(music: MusicChoice | null, until: number, every = 1): number[] {
  if (!music?.bpm) return [];
  const step = (60 / music.bpm) * every;
  const first = Math.ceil((music.start - music.offset) / step - 1e-6) * step + music.offset - music.start;
  const times: number[] = [];
  for (let t = first; t <= until + 1e-6; t += step) times.push(Math.max(0, t));
  return times;
}

export function beatStep(settings: Pick<EditSettings, 'beat'>): number {
  return settings.beat === 'bar' ? 4 : 1;
}
