import type { Grade, Lut } from '@/core/color';
import type { LogStage } from '@/core/log';
import type { Stage } from '@/core/scene';
import type { Cue } from '@/core/soundscape';
import type { AmbienceId, FrameRate, FrameSample, MediaItem, Sighting, SoundProfile, Speech, SpeechLang } from '@/core/types';

/**
 * Contrato entre la app y el procesamiento de vídeo.
 * La interfaz solo conoce este archivo; cada plataforma aporta su implementación.
 */
export interface VideoEngine {
  readonly id: 'avfoundation' | 'webcodecs' | 'unavailable';
  readonly label: string;
  /** Por qué falta alguna capacidad, en palabras para el usuario. null si está completo. */
  readonly limitation: string | null;
  readonly canAnalyze: boolean;
  readonly canExport: boolean;
  /** Música, efectos, capas, títulos, velocidad y encuadre. Sin esto, la app los enseña como pendientes. */
  readonly canCompose: boolean;
  /** El color necesita la tarjeta gráfica; si falta, todo lo demás funciona. */
  readonly canColor: boolean;

  probe(uri: string): Promise<ProbeResult>;
  /** Convierte un vídeo que `probe` da por ilegible en otro que sí se lee, y devuelve su dirección temporal. */
  adapt?(uri: string, options: TaskOptions): Promise<string>;
  analyze(uri: string, media: Pick<MediaItem, 'kind' | 'duration' | 'hasAudio'>, options: TaskOptions): Promise<Analysis>;
  /** Duración y pulso de una canción importada. */
  readMusic(uri: string): Promise<MusicInfo>;
  render(job: RenderJob, options: TaskOptions): Promise<RenderOutput>;
  /** Un solo fotograma del montaje, a tamaño completo. */
  still?(job: Omit<RenderJob, 'fps' | 'bitrate'>, time: number): Promise<string>;
  /** Si este dispositivo puede codificar vídeo de ese tamaño. */
  canEncode?(width: number, height: number): Promise<boolean>;
  /** Escribir lo que se dice. Sin esto, los subtítulos automáticos no se ofrecen. */
  speech?: SpeechEngine;
}

export interface SpeechEngine {
  /** Lo que ocupa el modelo, que se descarga la primera vez. */
  readonly bytes: number;
  /** true si el modelo ya está en el dispositivo. */
  ready(): Promise<boolean>;
  forget(): Promise<void>;
  /** null si no se oye hablar. */
  transcribe(uri: string, duration: number, options: SpeechOptions): Promise<Speech | null>;
}

export interface SpeechOptions extends TaskOptions {
  /** Sin valor, lo detecta. */
  lang?: SpeechLang;
  /** De 0 a 1 mientras se prepara el modelo. */
  onDownload?: (fraction: number) => void;
}

export interface Analysis {
  samples: FrameSample[];
  sound: SoundProfile | null;
  /** null = el reconocimiento no está disponible aquí. */
  sightings: Sighting[] | null;
}

export interface MusicInfo {
  duration: number;
  bpm: number | null;
  offset: number;
  /** Segundo en el que la canción rompe, si se distingue. */
  drop: number | null;
}

export interface TaskOptions {
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  capturedAt: number | null;
  /** false si el dispositivo no puede decodificar el vídeo. */
  playable: boolean;
  codec: string | null;
  /** El archivo dice que está grabado en Apple Log. */
  log?: boolean;
  /** Qué hace este navegador con sus colores; ver `LOG_CASTS`. */
  logCast?: number;
  /** Imágenes por segundo. */
  fps?: number;
  /** Formato exacto, para poder diagnosticar un vídeo que no se abre. */
  detail?: string;
}

/** El montaje completo, listo para dibujarse y oírse. Lo consumen la vista previa y la exportación. */
export interface Montage extends Stage {
  grade: Grade;
  lut: { table: Lut; amount: number } | null;
  log: LogStage | null;
  music: { uri: string; start: number; duration: number; volume: number } | null;
  /** Volumen de la música cada décima de segundo, o null si no baja. */
  duck: number[] | null;
  /** Efectos de sonido ya colocados y su volumen general. */
  cues: Cue[];
  cueLevel: number;
  ambience: { id: AmbienceId; volume: number } | null;
  /** Narración grabada: lo demás baja mientras suena. */
  voice: { uri: string; start: number; duration: number; volume: number }[];
  /** Direcciones de las imágenes propias que se usan como capa. */
  images: Record<string, string | null>;
}

export interface RenderJob {
  width: number;
  height: number;
  fps: FrameRate;
  bitrate: number;
  montage: Montage;
}

export interface RenderOutput {
  /** URI temporal: quien llama la guarda en el almacén de la app. */
  uri: string;
  mimeType: string;
  duration: number;
  /** Avisos que no impiden exportar, como un clip cuyo sonido no se pudo leer. */
  warnings: string[];
}

export type EngineErrorCode = 'unavailable' | 'unreadable' | 'undecodable' | 'no-encoder' | 'cancelled' | 'failed';

export class EngineError extends Error {
  constructor(
    readonly code: EngineErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

export function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new EngineError('cancelled', 'Cancelado');
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Ha ocurrido un error inesperado.';
}
