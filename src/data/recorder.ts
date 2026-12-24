/** Grabación con el micrófono. En esta plataforma todavía no está. */
export interface Recording {
  /** Termina y entrega lo grabado; null si no se ha oído nada. */
  stop: () => Promise<{ file: Blob; duration: number } | null>;
  cancel: () => void;
  /** Volumen de 0 a 1 ahora mismo, para enseñar que oye. */
  level: () => number;
}

export const canRecord = false;

export async function startRecording(): Promise<Recording> {
  throw new Error('La grabación de voz no está disponible aquí.');
}
