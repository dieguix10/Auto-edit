import type { ReactNode } from 'react';

import type { Crop, Mask, PhotoEdit, Point } from '@/core/photo/types';
import type { Histogram, PhotoLab } from '@/engine/photoTypes';

/** Qué hace un dedo sobre la foto. Con dos, siempre se acerca y se mueve. */
export type StageMode =
  | { kind: 'look' }
  /** Toca un punto. */
  | { kind: 'tap' }
  /** Pinta un trazo. `r`, en partes del lado mayor con la foto entera a la vista: al acercarse, pinta más fino. */
  | { kind: 'paint'; r: number }
  | { kind: 'shape'; mask: Mask & { kind: 'linear' | 'radial' } }
  | { kind: 'crop' };

export interface StageProps {
  uri: string;
  edit: PhotoEdit;
  mode: StageMode;
  /** Máscara que se enseña en rojo. */
  show: string | null;
  plain: boolean;
  clip: boolean;
  /** Si está, se llama con el reparto de luz después de cada cambio. */
  onHistogram?: (h: Histogram) => void;
  onLab: (lab: PhotoLab) => void;
  onError: (message: string) => void;
  /** Punto de la foto original. */
  onTap: (at: Point) => void;
  onPaint: (path: Point[], phase: 'start' | 'move' | 'end' | 'cancel', r: number) => void;
  onShape: (mask: Mask, phase: 'start' | 'move') => void;
  onCrop: (crop: Crop, phase: 'start' | 'move') => void;
  /** Mantener pulsado enseña la original. */
  onHold: (on: boolean) => void;
  children?: ReactNode;
}
