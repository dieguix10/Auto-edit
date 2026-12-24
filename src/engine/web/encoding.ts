import { getFirstEncodableVideoCodec } from 'mediabunny';

import { EngineError } from '../types';
import { fitSize } from './source';

/** Suficiente para exportar a 1080p y mucho más rápido que conservar un 4K. */
const LONGEST = 1920;
const BITS_PER_PIXEL = 5;

/** Con qué se guarda un vídeo convertido, para que después este mismo navegador lo lea sin esfuerzo. */
export async function encodingFor(sourceWidth: number, sourceHeight: number) {
  const size = fitSize(sourceWidth, sourceHeight, LONGEST);
  const width = size.width - (size.width % 2);
  const height = size.height - (size.height % 2);
  const bitrate = Math.round(width * height * BITS_PER_PIXEL);
  const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width, height, bitrate });
  if (!codec) throw new EngineError('no-encoder', 'este navegador no puede codificar vídeo');
  return { width, height, bitrate, codec };
}
