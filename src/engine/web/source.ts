import { ALL_FORMATS, BlobSource, Input, type InputVideoTrack } from 'mediabunny';

import { blobForUri } from '@/data/blobRegistry';

import { EngineError } from '../types';

export function blobOf(uri: string): Blob {
  const blob = blobForUri(uri);
  if (!blob) throw new EngineError('unreadable', 'El archivo original ya no está disponible.');
  return blob;
}

export function open(uri: string): Input {
  return new Input({ source: new BlobSource(blobOf(uri)), formats: ALL_FORMATS });
}

export async function videoTrack(input: Input): Promise<InputVideoTrack> {
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new EngineError('unreadable', 'El archivo no contiene vídeo.');
  if (!(await track.canDecode())) {
    const codec = await track.getCodec();
    throw new EngineError(
      'undecodable',
      codec === 'hevc'
        ? 'Este navegador no puede leer HEVC, el formato habitual del iPhone. En iPhone sí funcionará; aquí, prueba con un vídeo H.264.'
        : 'Este navegador no puede leer el códec de este vídeo.',
    );
  }
  return track;
}

/** Tamaño al que conviene decodificar: el necesario para verse nítido y nunca más que el original. */
export function fitSize(width: number, height: number, longest: number): { width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(width, height));
  return { width: Math.max(2, Math.round(width * scale)), height: Math.max(2, Math.round(height * scale)) };
}

export async function trackSize(track: InputVideoTrack, longest: number) {
  return fitSize(await track.getDisplayWidth(), await track.getDisplayHeight(), longest);
}

export function makeCanvas(width: number, height: number, readBack = false): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: readBack });
  if (!ctx) throw new EngineError('failed', 'El navegador no ha podido crear la superficie de dibujo.');
  return { canvas, ctx };
}

/** Foto a un tamaño manejable. Respeta la orientación que indica el archivo. */
export async function photoBitmap(uri: string, longest: number): Promise<ImageBitmap> {
  const full = await createImageBitmap(blobOf(uri));
  const { width, height } = fitSize(full.width, full.height, longest);
  if (width === full.width) return full;
  const { canvas, ctx } = makeCanvas(width, height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(full, 0, 0, width, height);
  full.close();
  return createImageBitmap(canvas);
}
