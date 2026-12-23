/** Modelo de dominio. Sin React, sin Expo: lo comparten la interfaz, los motores y las pruebas. */

export type OutputFormat = '9:16' | '16:9' | '4:5' | '1:1';
export type StyleId = 'cinematic' | 'podcast' | 'travel' | 'social';
export type TransitionLevel = 'none' | 'soft' | 'strong';
export type TransitionKind = 'black' | 'dissolve' | 'flash' | 'zoom';
export type Resolution = '720p' | '1080p' | '2160p';
export type FrameRate = 24 | 30 | 60;
export type Quality = 'light' | 'normal' | 'high';

/** Medidas de un fotograma muestreado. Todas van de 0 a 1, salvo `t` y `look`. */
export interface FrameSample {
  /** Segundo dentro del archivo original. */
  t: number;
  /** Luminancia media. */
  luma: number;
  /** Diferencia media con la muestra anterior. */
  motion: number;
  /** Energía de bordes: más alta cuanto más enfocada está la imagen. */
  sharpness: number;
  /** Diferencia entre claros y oscuros. */
  contrast?: number;
  /** Intensidad del color. */
  color?: number;
  /** Cambios bruscos de dirección de la cámara. */
  shake?: number;
  /** Doce grises que resumen la composición, para reconocer planos parecidos. */
  look?: number[];
}

/** Sonido del archivo original en pasos regulares. */
export interface SoundProfile {
  step: number;
  /** 0 = −60 dB, 1 = 0 dB. */
  level: number[];
  /** Parte de la energía que cae en la banda de la voz. */
  voice: number[];
}

export type SubjectKind = 'vehicle' | 'person' | 'animal';

/** Algo que el modelo ha reconocido en un fotograma. */
export interface Sighting {
  t: number;
  kind: SubjectKind;
  score: number;
  /** Izquierda, arriba, ancho y alto, de 0 a 1. */
  box: [number, number, number, number];
}

export interface MediaItem {
  id: string;
  kind: 'video' | 'photo';
  /** Referencia estable dentro del almacén de la app; no es una URI. */
  ref: string;
  name: string;
  width: number;
  height: number;
  /** Segundos. Las fotos valen 0: no tienen duración propia. */
  duration: number;
  size: number;
  hasAudio: boolean | null;
  /** Milisegundos desde época, si el archivo lo indica. */
  capturedAt: number | null;
  /** null = todavía sin analizar. */
  samples: FrameSample[] | null;
  sound?: SoundProfile | null;
  /** null o ausente = no se ha pasado el reconocimiento. */
  sightings?: Sighting[] | null;
  /** Versión del análisis con la que se midió. */
  analysis?: number;
  /** Lo que ha decidido el usuario; sin valor, decide AutoCut. */
  use?: 'must' | 'skip';
}

/** Encuadre: centro de interés (0 a 1 sobre el original) y ampliación. Con destino, se mueve. */
export interface Framing {
  x: number;
  y: number;
  zoom: number;
  toX?: number;
  toY?: number;
  toZoom?: number;
}

/** Tramo de un archivo colocado en la línea de tiempo. */
export interface Clip {
  id: string;
  mediaId: string;
  /** Segundo del original donde empieza. */
  start: number;
  /** Segundos que ocupa en el montaje. */
  duration: number;
  /** 1 = normal. Del original se usan `duration * speed` segundos. */
  speed?: number;
  /** 1 = como se grabó. */
  volume?: number;
  framing?: Framing;
  text?: string;
}

export interface MusicChoice {
  /** Pista incluida, o null si el archivo es del usuario. */
  track: string | null;
  /** Archivo importado, o null si es una pista incluida. */
  ref: string | null;
  name: string;
  duration: number;
  /** null = no se ha encontrado un pulso claro. */
  bpm: number | null;
  /** Segundo del primer compás. */
  offset: number;
  /** Segundo de la canción en el que empieza el montaje. */
  start: number;
  volume: number;
}

export type LookId = 'natural' | 'cinema' | 'night' | 'golden' | 'film' | 'chrome' | 'neon' | 'mono';

export interface ColorSettings {
  look: LookId;
  /** 0 a 1. */
  amount: number;
  /** De −1 a 1. */
  exposure: number;
  contrast: number;
  saturation: number;
  warmth: number;
  /** De 0 a 1. */
  vignette: number;
  grain: number;
  lut: { ref: string; name: string } | null;
}

export type TitleStyle = 'clean' | 'cinema' | 'bold';
export type TitlePlace = 'top' | 'center' | 'bottom';

export interface TitleSettings {
  text: string;
  style: TitleStyle;
  place: TitlePlace;
  seconds: number;
}

export interface EditSettings {
  style: StyleId;
  format: OutputFormat;
  /** Segundos, o null para usar todo el material. */
  targetDuration: number | null;
  transitions: TransitionLevel;
  transition: TransitionKind;
  /** 1 = el del estilo; 2 = el doble de cortes. */
  pace: number;
  priority: 'style' | 'action' | 'detail' | 'calm';
  subject: 'any' | SubjectKind;
  order: 'date' | 'import' | 'best' | 'mixed';
  /** Evita planos que se parezcan entre sí. */
  variety: boolean;
  /** Evita los tramos movidos. */
  steady: boolean;
  /** Quita las pausas en las tomas largas. */
  silences: boolean;
  /** Pausa más corta que se recorta, en segundos. */
  silenceGap: number;
  reframe: 'smart' | 'center';
  photoMotion: boolean;
  /** Cambia para obtener otra versión con los mismos ajustes. */
  seed: number;
  music: MusicChoice | null;
  beat: 'off' | 'beat' | 'bar';
  /** Baja la música cuando alguien habla. */
  duck: boolean;
  /** Volumen general del sonido original. */
  sourceVolume: number;
  color: ColorSettings;
  title: TitleSettings | null;
}

export interface ExportRecord {
  id: string;
  ref: string;
  createdAt: number;
  width: number;
  height: number;
  duration: number;
  size: number;
  mimeType: string;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  settings: EditSettings;
  media: MediaItem[];
  /** null hasta que el editor automático haya generado un montaje. */
  timeline: Clip[] | null;
  exports: ExportRecord[];
}
