import type { ClipEdges } from './timeline';
import type { Clip, SfxId, SoundDesign, TransitionKind } from './types';

/** Un efecto colocado: `at` es el segundo del montaje en el que golpea. */
export interface Cue {
  id: SfxId;
  at: number;
  gain: number;
  /** Lo ha puesto quien edita, y no el diseño automático. */
  own?: boolean;
}

/** Sonido que acompaña a cada transición. Las que no hacen nada con el espacio van en silencio. */
const MOVES: Partial<Record<TransitionKind, { id: SfxId; gain: number }>> = {
  whip: { id: 'whoosh', gain: 0.75 },
  zoom: { id: 'whoosh', gain: 0.65 },
  spin: { id: 'whoosh', gain: 0.75 },
  slide: { id: 'swish', gain: 0.6 },
  blur: { id: 'swish', gain: 0.35 },
  flash: { id: 'shutter', gain: 0.7 },
  leak: { id: 'reverse', gain: 0.45 },
  glitch: { id: 'glitch', gain: 0.6 },
};

/** Segundos entre dos barridos automáticos: más juntos, cansan. */
const APART = 0.85;

interface Input {
  clips: Clip[];
  offsets: number[];
  edges: ClipEdges[];
  design: SoundDesign;
  hasTitle: boolean;
}

/** Segundo en el que empieza el momento fuerte, según lo que decidió el editor automático. */
export function peakTime(clips: Pick<Clip, 'note'>[], offsets: number[]): number | null {
  const i = clips.findIndex((c) => c.note?.role === 'peak');
  return i > 0 ? offsets[i] : null;
}

/** Reparte los efectos de sonido siguiendo los cortes. No se guarda: se vuelve a calcular si cambia el montaje. */
export function placeSounds({ clips, offsets, edges, design, hasTitle }: Input): Cue[] {
  const cues: Cue[] = [];
  const peak = peakTime(clips, offsets);
  if (design.hits && hasTitle && clips[0]?.sound == null) cues.push({ id: 'boom', at: 0.05, gain: 0.8 });
  if (peak != null) {
    if (design.rise && peak > 2.2) cues.push({ id: 'riser', at: peak, gain: 0.55 });
    if (design.hits) cues.push({ id: 'impact', at: peak, gain: 0.85 });
  }
  let last = -APART;
  clips.forEach((clip, i) => {
    if (clip.sound === 'none') return;
    if (clip.sound) {
      cues.push({ id: clip.sound, at: offsets[i], gain: 0.85, own: true });
      last = offsets[i];
      return;
    }
    const move = edges[i].in > 0 && i > 0 ? MOVES[edges[i].enter] : undefined;
    // En el momento fuerte ya suena el golpe.
    if (!design.moves || !move || offsets[i] - last < APART || (design.hits && offsets[i] === peak)) return;
    cues.push({ ...move, at: offsets[i] });
    last = offsets[i];
  });
  // Un clip silenciado a mano manda también sobre el golpe y la subida.
  const muted = clips.flatMap((c, i) => (c.sound === 'none' ? [offsets[i]] : []));
  return cues.filter((c) => c.own || !muted.some((t) => Math.abs(t - c.at) < 0.06)).sort((a, b) => a.at - b.at);
}
