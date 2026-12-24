import type { Clip, EditSettings, MediaItem } from '@/core/types';

export interface PlayerHandle {
  play: (muted?: boolean) => void;
  pause: () => void;
  seek: (time: number) => void;
}

export interface PlayerProps {
  clips: Clip[];
  media: MediaItem[];
  settings: EditSettings;
  /** Caja máxima disponible; el encuadre se ajusta dentro. */
  maxWidth: number;
  maxHeight: number;
  onTime?: (time: number) => void;
  onPlaying?: (playing: boolean) => void;
}
