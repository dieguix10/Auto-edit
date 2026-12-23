/** Lo que el reproductor del montaje necesita de un vídeo, sea cual sea la plataforma. */
export interface SlotHandle {
  /** Deja el vídeo preparado y en pausa en `at`. */
  load: (uri: string, at: number) => void;
  play: () => void;
  pause: () => void;
  /** Segundo actual del archivo; mientras busca, el destino. */
  time: () => number;
  ended: () => boolean;
}
