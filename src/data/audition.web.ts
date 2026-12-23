import { resolveUri } from './mediaStore';
import { trackUri } from './tracks';

let player: HTMLAudioElement | null = null;
let notify: ((playing: string | null) => void) | null = null;

/** Escucha rápida de una canción antes de elegirla. Solo suena una a la vez. */
export async function audition(id: string, source: { track?: string; ref?: string; start: number }, onChange: (playing: string | null) => void): Promise<void> {
  stopAudition();
  // El elemento se crea dentro del toque para que iPhone lo deje sonar.
  const audio = new Audio();
  player = audio;
  notify = onChange;
  audio.onended = () => stopAudition();
  const uri = source.track ? trackUri(source.track) : source.ref ? await resolveUri(source.ref) : null;
  if (!uri || player !== audio) return;
  audio.src = uri;
  audio.currentTime = source.start;
  onChange(id);
  await audio.play().catch(() => player === audio && stopAudition());
}

export function stopAudition(): void {
  player?.pause();
  player = null;
  notify?.(null);
  notify = null;
}
