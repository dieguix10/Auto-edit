import type { Crop, Mask, PhotoEdit, Point } from '@/core/photo/types';

/** Trozo del recorte que se ve, de 0 a 1. Puede salirse de él. */
export interface PhotoView {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DrawOptions {
  /** La foto original con el mismo encuadre. */
  plain?: boolean;
  /** Enseña también lo que queda fuera del recorte. */
  free?: boolean;
  /** Máscara que se pinta en rojo. */
  show?: string | null;
  /** Marca lo quemado y lo cegado. */
  clip?: boolean;
}

export interface SaveOptions {
  /** Lado mayor en puntos, o null para el tamaño original. */
  longest: number | null;
  type: 'image/jpeg' | 'image/png';
  quality: number;
  takenAt?: number | null;
  onProgress?: (fraction: number) => void;
}

/** Cuántos puntos hay de cada valor, por canal: 64 casillas de 0 a 1. */
export type Histogram = Record<'r' | 'g' | 'b', number[]>;

/** Una foto abierta en el estudio. */
export interface PhotoLab {
  readonly width: number;
  readonly height: number;
  /** Dibuja en el lienzo con el que se abrió. */
  draw(edit: PhotoEdit, view: PhotoView, options?: DrawOptions): void;
  resize(width: number, height: number): void;
  /** Se llama cuando llega algo que faltaba para dibujar bien: una LUT, una máscara, la foto a tamaño completo. */
  watch(onReady: (() => void) | null): void;
  histogram(edit: PhotoEdit): Histogram;
  /** Miniaturas del centro de la foto con cada edición. Faltan las que aún esperan su LUT. */
  samples(edits: [string, PhotoEdit][]): Record<string, string>;
  auto(edit: PhotoEdit): PhotoEdit['tone'];
  level(crop: Crop): number | null;
  /** Color original en un punto, de 0 a 1. */
  colorAt(point: Point): [number, number, number];
  labAt(point: Point): [number, number, number];
  patch(edit: PhotoEdit, path: Point[], r: number): { dx: number; dy: number };
  /** Selecciona lo que haya en esos puntos, o el protagonista si no se da ninguno. null si no encuentra nada. */
  select(points: Point[] | null, onto?: { mask: Mask & { kind: 'area' }; remove: boolean } | null): Promise<Blob | null>;
  save(edit: PhotoEdit, options: SaveOptions): Promise<Blob>;
  cover(edit: PhotoEdit): Promise<Blob | null>;
  dispose(): void;
}

export interface PhotoStudioEngine {
  readonly available: boolean;
  open: (uri: string, canvas: HTMLCanvasElement) => Promise<PhotoLab>;
}
