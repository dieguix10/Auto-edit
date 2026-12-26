import type { LookId, OpenLutId } from '../types';

/** Punto de la foto original, de 0 a 1 en cada lado. */
export type Point = [x: number, y: number];

/** De −1 a 1, y 0 es sin tocar, salvo donde se diga otra cosa. */
export interface Tone {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  temp: number;
  tint: number;
  vibrance: number;
  saturation: number;
  clarity: number;
  texture: number;
  dehaze: number;
}

/** Lo que se puede cambiar dentro de una máscara. Se suma a lo de toda la foto. */
export interface LocalTone {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  temp: number;
  tint: number;
  saturation: number;
  clarity: number;
  dehaze: number;
  sharpen: number;
  denoise: number;
  /** Desenfoque de objetivo, de 0 a 1. */
  blur: number;
}

export type HueId = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'purple' | 'magenta';
/** Tono, saturación y luz de una familia de color. */
export type Mix = [hue: number, saturation: number, light: number];

export type CurveId = 'rgb' | 'r' | 'g' | 'b';
/** Puntos de izquierda a derecha. Sin puntos propios es una recta. */
export type Curve = Point[];

export interface Wheel {
  /** Grados. */
  hue: number;
  /** De 0 a 1. */
  amount: number;
  light: number;
}
export type WheelId = 'shadows' | 'mids' | 'highlights';

export type FilmId = Exclude<OpenLutId, 'aces' | 'agx' | 'agxPunch'>;
/** Aspectos de la app, películas de la comunidad o una LUT del usuario. */
export type PhotoLook = { kind: 'look'; id: LookId } | { kind: 'film'; id: FilmId } | { kind: 'own'; ref: string; name: string };

export interface Crop {
  /** Recuadro sobre la foto ya girada, de 0 a 1. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Cuartos de vuelta hacia la derecha. */
  turns: number;
  /** Grados, de −45 a 45. */
  angle: number;
  flip: boolean;
  /** Corrección de perspectiva, de −1 a 1. */
  vertical: number;
  horizontal: number;
  /** Proporción fijada (ancho / alto), 'original' o libre. */
  aspect: number | 'original' | null;
}

interface MaskBase {
  id: string;
  name: string;
  invert: boolean;
  /** De 0 a 1: cuánto se nota la máscara entera. */
  amount: number;
  tone: LocalTone;
}

export interface Stroke {
  path: Point[];
  /** Radio en partes del lado mayor. */
  r: number;
  /** De 0 (borde duro) a 1. */
  soft: number;
  erase: boolean;
}

export type Mask = MaskBase &
  (
    | { kind: 'linear'; from: Point; to: Point }
    | { kind: 'radial'; center: Point; /** En partes del lado mayor. */ rx: number; ry: number; /** Grados. */ turn: number; feather: number }
    /** Selección hecha por el modelo, guardada como imagen, con retoques de pincel encima. */
    | { kind: 'area'; ref: string; strokes: Stroke[] }
    | { kind: 'brush'; strokes: Stroke[] }
    | { kind: 'light'; low: number; high: number; feather: number }
    | { kind: 'color'; /** Color elegido en Oklab. */ lab: [number, number, number]; range: number }
  );
export type MaskKind = Mask['kind'];

/** Zona tapada con otra parte de la foto. */
export interface Patch {
  id: string;
  path: Point[];
  /** En partes del lado mayor. */
  r: number;
  /** De dónde se copia, respecto a la zona. */
  dx: number;
  dy: number;
}

export interface PhotoEdit {
  tone: Tone;
  mixer: Record<HueId, Mix>;
  curves: Record<CurveId, Curve>;
  wheels: Record<WheelId, Wheel>;
  /** Hacia qué lado se reparte la luz entre sombras y luces. */
  balance: number;
  sharpen: number;
  denoise: number;
  look: PhotoLook;
  lookAmount: number;
  effects: { vignette: number; vignetteSize: number; grain: number; grainSize: number; glow: number; fade: number };
  crop: Crop;
  masks: Mask[];
  patches: Patch[];
}

/** Medidas de la imagen a partir de las que se decide lo automático. Todo en valores de pantalla de 0 a 1. */
export interface PhotoStats {
  /** 256 casillas que suman 1. */
  histogram: number[];
  /** Color medio de lo poco saturado. */
  grey: [number, number, number];
  /** Cuánto de la imagen es poco saturado. */
  greyShare: number;
  /** Croma media, de 0 a 1. */
  chroma: number;
}
