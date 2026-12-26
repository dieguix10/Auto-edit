/** Modelo de dominio. Sin React, sin Expo: lo comparten la interfaz, los motores y las pruebas. */

export type OutputFormat = '9:16' | '16:9' | '4:5' | '1:1';
export type StyleId = 'cinematic' | 'travel' | 'vlog' | 'social' | 'sport' | 'event' | 'memories' | 'food' | 'product' | 'podcast';
/** Foto de un estilo o, para plantillas con un tema propio, otra. */
export type ArtId = StyleId | 'pets' | 'canyon' | 'lake' | 'trumpet' | 'autumn' | 'sail' | 'rome' | 'house' | 'city' | 'court' | 'car';
export type TransitionLevel = 'none' | 'soft' | 'strong';
export type TransitionKind = 'black' | 'dissolve' | 'flash' | 'zoom' | 'whip' | 'slide' | 'spin' | 'blur' | 'glitch' | 'leak';
/** `mixed` reparte varias según lo fuerte que sea cada corte. */
export type TransitionChoice = TransitionKind | 'mixed';
export type Resolution = '720p' | '1080p' | '2160p';
export type FrameRate = 24 | 25 | 30 | 60;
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
  /** Color medio: rojo, verde y azul. */
  rgb?: [number, number, number];
}

/** Sonido del archivo original en pasos regulares. */
export interface SoundProfile {
  step: number;
  /** 0 = −60 dB, 1 = 0 dB. */
  level: number[];
  /** Parte de la energía que cae en la banda de la voz. */
  voice: number[];
}

export type SubjectKind = 'person' | 'animal' | 'food' | 'vehicle' | 'object';

/** Algo que el modelo ha reconocido en un fotograma. */
export interface Sighting {
  t: number;
  kind: SubjectKind;
  score: number;
  /** Izquierda, arriba, ancho y alto, de 0 a 1. */
  box: [number, number, number, number];
  /** Centro de la cara, si es una persona y se le ve. El del cuerpo no sirve: un brazo estirado lo desplaza. */
  face?: [number, number];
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
  /** Lo que ocupaba el archivo elegido, si al importarlo se ha convertido. */
  originalSize?: number;
  hasAudio: boolean | null;
  /** Milisegundos desde época, si el archivo lo indica. */
  capturedAt: number | null;
  /** null = todavía sin analizar. */
  samples: FrameSample[] | null;
  sound?: SoundProfile | null;
  /** null o ausente = no se ha pasado el reconocimiento. */
  sightings?: Sighting[] | null;
  /** Lo que se dice, si se han pedido subtítulos. null = se ha escuchado y nadie habla. */
  speech?: Speech | null;
  /** Versión del análisis con la que se midió. */
  analysis?: number;
  /** Grabado en Apple Log, según el archivo o el usuario. Sin valor, no se sabe. */
  log?: boolean;
  /** Qué hizo el navegador con sus colores al leerlo; posición en `LOG_CASTS`. Sin valor, nada. */
  logCast?: number;
  /** Imágenes por segundo del archivo. Sin valor, no se sabe. */
  fps?: number;
  /** Lo que ha decidido el usuario; sin valor, decide AutoCut. */
  use?: 'must' | 'skip';
}

/** Palabra reconocida, con su principio y su final en segundos del original. */
export type SpokenWord = [text: string, from: number, to: number];
export type SpeechLang = 'es' | 'en' | 'fr' | 'de';

/** Lo que se dice en una toma. */
export interface Speech {
  lang: SpeechLang;
  words: SpokenWord[];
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

/** Papel de un plano dentro del montaje. */
export type Role = 'open' | 'build' | 'peak' | 'close';

/** Rasgos medidos de un plano. Sirven para ordenarlo y para explicar por qué está ahí. */
export type Trait = 'wide' | 'close' | 'motion' | 'calm' | 'sharp' | 'voice' | 'must' | SubjectKind;

export interface ClipNote {
  role: Role;
  traits: Trait[];
}

/** Rampa de velocidad: rápido-lento-rápido, acelerar o frenar. */
export type Ramp = 'hit' | 'in' | 'out';

export type ClipEffect = 'punch' | 'shake' | 'glitch' | 'glow' | 'dream' | 'mono' | 'mirror';

export type SfxId = 'whoosh' | 'swish' | 'impact' | 'boom' | 'riser' | 'reverse' | 'shutter' | 'glitch' | 'pop' | 'sparkle';
export type AmbienceId = 'rain' | 'sea' | 'wind' | 'fire' | 'night' | 'vinyl';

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
  /** Transición al entrar; sin valor, la del montaje. */
  transition?: TransitionKind | 'cut';
  effect?: ClipEffect;
  ramp?: Ramp;
  /** Sonido al entrar; sin valor, lo decide el diseño de sonido. */
  sound?: SfxId | 'none';
  /** Por qué lo puso ahí el editor automático. */
  note?: ClipNote;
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
  /** Segundo de la canción en el que rompe con más fuerza, si se ha encontrado. */
  drop?: number | null;
}

/** Sonidos que se añaden solos. Se colocan al dibujar el montaje, así que siguen a los cortes si los mueves. */
export interface SoundDesign {
  /** Volumen de los efectos. */
  level: number;
  /** Barridos en las transiciones. */
  moves: boolean;
  /** Golpes en el título y en el momento fuerte. */
  hits: boolean;
  /** Subida de tensión antes del momento fuerte. */
  rise: boolean;
  ambience: AmbienceId | null;
  ambienceLevel: number;
}

export type LookId =
  | 'natural'
  | 'cinema'
  | 'blockbuster'
  | 'golden'
  | 'summer'
  | 'pastel'
  | 'fresh'
  | 'forest'
  | 'film'
  | 'seventies'
  | 'moody'
  | 'night'
  | 'neon'
  | 'chrome'
  | 'mono'
  | 'noir';

/** Conversiones para vídeo grabado en Apple Log. */
export type LogLutId = 'natural' | 'soft' | 'punch' | 'warm' | 'teal' | 'print' | 'night' | 'golden' | 'mono';
/** Las hechas por otras personas, con licencia libre. */
export type OpenLutId = 'aces' | 'agx' | 'agxPunch' | 'cine250' | 'cine500' | 'portra' | 'gold' | 'ektar' | 'pro400h' | 'velvia' | 'kodachrome' | 'ektachrome';

export interface ColorSettings {
  look: LookId;
  /** 0 a 1. */
  amount: number;
  /** De −1 a 1. */
  exposure: number;
  contrast: number;
  saturation: number;
  warmth: number;
  /** De −1 a 1: abre o cierra las zonas oscuras y las claras. */
  shadows: number;
  highlights: number;
  /** De 0 a 1. */
  detail: number;
  vignette: number;
  grain: number;
  /** De 0 a 1: iguala la luz y el tono entre tomas distintas. */
  match: number;
  /** Tono que se conserva, en grados, con el resto en blanco y negro. */
  keep: number | null;
  /** Importada, para imagen ya normal (Rec. 709). Se aplica al final. */
  lut: { ref: string; name: string } | null;
  /** LUT de Apple Log. Va antes que todo lo demás. null = quitada; ausente = nadie ha decidido. */
  log?: { id: LogLutId | OpenLutId | 'own'; amount: number; own?: { ref: string; name: string } } | null;
}

export type TitleStyle = 'clean' | 'cinema' | 'bold' | 'serif' | 'poster' | 'hand' | 'mono' | 'box' | 'outline' | 'neon';
export type TitlePlace = 'top' | 'center' | 'bottom';
export type TextAnim = 'fade' | 'rise' | 'pop' | 'type' | 'spread';

export interface TitleSettings {
  text: string;
  style: TitleStyle;
  place: TitlePlace;
  seconds: number;
  anim?: TextAnim;
  color?: string;
}

/** `plain` texto limpio, `box` sobre fondo, `follow` resalta la palabra que suena, `word` de una en una. */
export type CaptionLook = 'plain' | 'box' | 'follow' | 'word';

/** Subtítulos sacados de lo que se dice. El texto vive en cada archivo, así que siguen a los cortes. */
export interface CaptionSettings {
  look: CaptionLook;
  place: TitlePlace;
  /** 1 = tamaño normal. */
  size: number;
  /** Color de la palabra que suena, o del texto si no se resalta ninguna. */
  color: string;
  upper: boolean;
}

/** Voz grabada encima del montaje. */
export interface VoiceTake {
  id: string;
  ref: string;
  /** Segundo del montaje en el que empieza. */
  start: number;
  duration: number;
  volume: number;
  size: number;
}

/** Partículas y luces que caen por encima de la imagen. */
export type AtmosphereId = 'bokeh' | 'dust' | 'snow' | 'rain' | 'confetti' | 'embers' | 'petals' | 'stars';
export type FrameId = 'bars' | 'instant' | 'viewfinder' | 'film' | 'line' | 'round' | 'date';

/** Efectos de todo el vídeo. Las intensidades van de 0 (apagado) a 1. */
export interface EffectSettings {
  glow: number;
  leak: number;
  film: number;
  vhs: number;
  prism: number;
  shake: number;
  /** Zoom que late con la música. */
  pulse: number;
  atmosphere: AtmosphereId | null;
  atmosphereAmount: number;
  frame: FrameId | null;
}

export type ShapeId = 'arrow' | 'circle' | 'underline' | 'burst' | 'heart' | 'star';

/** Texto, emoji, dibujo o imagen colocado encima del vídeo. */
export interface OverlayItem {
  id: string;
  kind: 'text' | 'emoji' | 'shape' | 'image';
  /** Lo que dice, el emoji, la forma o el nombre del archivo. */
  text: string;
  /** Archivo de una imagen propia. */
  ref?: string;
  style: TitleStyle;
  color: string;
  /** Centro, de 0 a 1 sobre la imagen final. */
  x: number;
  y: number;
  /** 1 = tamaño normal. */
  size: number;
  /** Grados. */
  turn: number;
  opacity: number;
  /** Segundo del montaje. En negativo, contado desde el final. */
  start: number;
  /** null = hasta el final. */
  seconds: number | null;
  anim: TextAnim;
}

export interface EditSettings {
  style: StyleId;
  format: OutputFormat;
  /** Segundos, o null para usar todo el material. */
  targetDuration: number | null;
  transitions: TransitionLevel;
  transition: TransitionChoice;
  /** 1 = el del estilo; 2 = el doble de cortes. */
  pace: number;
  priority: 'style' | 'action' | 'detail' | 'calm';
  subject: 'any' | SubjectKind;
  /** `story` ordena por estructura: apertura, desarrollo, momento fuerte y cierre. */
  order: 'story' | 'date' | 'import' | 'best' | 'mixed';
  /** Planos largos al empezar, cortos en el momento fuerte y uno largo para cerrar. */
  arc: boolean;
  /** Rampas de velocidad en los planos de más acción. */
  ramps: boolean;
  /** El estilo lo elige AutoCut después de mirar el material. */
  autoStyle: boolean;
  /** Evita planos que se parezcan entre sí. */
  variety: boolean;
  /** Evita los tramos movidos. */
  steady: boolean;
  /** Quita las pausas en las tomas largas. */
  silences: boolean;
  /** Pausa más corta que se recorta, en segundos. */
  silenceGap: number;
  reframe: 'smart' | 'center';
  /** Qué hacer cuando la toma no tiene la forma del vídeo final. */
  fit: 'fill' | 'blur' | 'black';
  photoMotion: boolean;
  /** Cambia para obtener otra versión con los mismos ajustes. */
  seed: number;
  music: MusicChoice | null;
  beat: 'off' | 'beat' | 'bar';
  /** Baja la música cuando alguien habla. */
  duck: boolean;
  /** Volumen general del sonido original. */
  sourceVolume: number;
  design: SoundDesign;
  color: ColorSettings;
  effects: EffectSettings;
  title: TitleSettings | null;
  /** null = sin subtítulos. */
  captions: CaptionSettings | null;
  /** Narración grabada con el micrófono. */
  voice: VoiceTake[];
  overlays: OverlayItem[];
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
  /** Lo que propuso el editor automático, para aprender de lo que cambies. null cuando ya se ha aprendido. */
  proposal?: Clip[] | null;
  exports: ExportRecord[];
}
