import type { ImagePickerAsset } from 'expo-image-picker';

import { sniff } from '@/core/photo';

import type { Wanted } from './openLibrary';

const VIDEO = /\.(mp4|m4v|mov|webm|mkv|3gp)$/i;
const PHOTO = /\.(jpe?g|png|webp|heic|heif|gif|avif|bmp|tiff?)$/i;
const ACCEPT: Record<Wanted, string> = { all: 'video/*,image/*', photos: 'image/*', videos: 'video/*' };

/**
 * iOS convierte los vídeos de la cámara antes de entregarlos, y hasta que acaba la página no sabe nada.
 * Si no lo consigue, avisa igual que si se hubiera cancelado. En los dos casos hay que explicarlo.
 */
export const preparesVideos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * Selector del navegador. No usa el de expo-image-picker porque ese abre todos los vídeos a la vez
 * en etiquetas <video> y espera sin límite; en un móvil puede no responder nunca.
 * Aquí no se abre nada: las medidas las leen después el motor y `readPhoto`, archivo por archivo.
 */
export async function openLibrary(want: Wanted): Promise<ImagePickerAsset[] | null> {
  return describe(await chooseFiles(ACCEPT[want]));
}

/** Lo que se ha soltado en la ventana, como si se hubiera elegido. */
export async function describe(files: File[]): Promise<ImagePickerAsset[] | null> {
  if (files.length === 0) return null;
  return Promise.all(files.map(async (file) => ({ uri: '', file, fileName: file.name, fileSize: file.size, type: await kindOf(file), width: 0, height: 0 })));
}

function chooseFiles(accept: string): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = true;
    input.style.display = 'none';
    const finish = () => {
      input.remove();
      resolve(Array.from(input.files ?? []));
    };
    input.addEventListener('change', finish, { once: true });
    input.addEventListener('cancel', finish, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

/** Algunas galerías entregan el archivo sin tipo o con uno genérico: entonces decide el nombre y, si no, el contenido. */
async function kindOf(file: File): Promise<'video' | 'image' | undefined> {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('image/')) return 'image';
  if (VIDEO.test(file.name)) return 'video';
  if (PHOTO.test(file.name)) return 'image';
  const kind = sniff(new Uint8Array(await file.slice(0, 64).arrayBuffer().catch(() => new ArrayBuffer(0))));
  return kind === 'video' ? 'video' : kind ? 'image' : undefined;
}

/** El navegador solo abre la galería dentro de un toque: se abre ya y la pantalla siguiente recoge lo elegido. */
export const opensAtOnce = true;
