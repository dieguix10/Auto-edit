import type { FilmId, PhotoLook } from '@/core/photo/types';
import { STYLE_ORDER, STYLES } from '@/core/styles';
import type { StyleId } from '@/core/types';
import type { LookArt } from '@/data/art';
import type { FirstStep } from '@/features/photo/first';
import type { IconName } from '@/ui/Icon';

export interface VideoPage {
  id: 'auto' | StyleId;
  title: string;
  promise: string;
}

export const VIDEO_PAGES: VideoPage[] = [
  { id: 'auto', title: 'AutoCut decide', promise: 'Elige tus vídeos y sale el montaje hecho' },
  ...STYLE_ORDER.map((id) => ({ id, title: STYLES[id].name, promise: STYLES[id].promise })),
];

export interface PhotoPage {
  id: LookArt;
  title: string;
  promise: string;
  look: PhotoLook | null;
}

const film = (id: FilmId): PhotoLook => ({ kind: 'film', id });

export const PHOTO_PAGES: PhotoPage[] = [
  { id: 'auto', title: 'Mejorar foto', promise: 'Corrige la luz y el color de un toque', look: null },
  { id: 'portra', title: 'Portra 400', promise: 'Pieles naturales y color suave', look: film('portra') },
  { id: 'velvia', title: 'Velvia 100', promise: 'Paisajes con el color a tope', look: film('velvia') },
  { id: 'gold', title: 'Gold 200', promise: 'El carrete de las vacaciones', look: film('gold') },
  { id: 'ektar', title: 'Ektar 100', promise: 'Rojos y verdes muy vivos', look: film('ektar') },
  { id: 'noir', title: 'Blanco y negro', promise: 'Con mucho contraste, como el cine clásico', look: { kind: 'look', id: 'noir' } },
];

export const PHOTO_STEPS: { id: FirstStep; title: string; detail: string; icon: IconName }[] = [
  { id: 'blur', title: 'Desenfocar el fondo', detail: 'La IA separa a la persona', icon: 'select' },
  { id: 'erase', title: 'Borrar algo que sobra', detail: 'Pinta encima y desaparece', icon: 'erase' },
  { id: 'crop', title: 'Recortar y enderezar', detail: 'Para historias, publicaciones o imprimir', icon: 'crop' },
  { id: 'mono', title: 'Fondo en blanco y negro', detail: 'Solo la persona se queda en color', icon: 'invert' },
];
