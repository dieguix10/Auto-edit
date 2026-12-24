import {
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  CustomVideoDecoder,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  registerDecoder,
  VideoSample,
} from 'mediabunny';

import { registerBlob } from '@/data/blobRegistry';

import { EngineError, throwIfCancelled, type TaskOptions } from '../types';
import { loadScript } from './assets';
import { makeCanvas, open, trackSize } from './source';

/** Suficiente para exportar a 1080p y mucho más rápido que conservar un 4K. */
const LONGEST = 1920;
const BITS_PER_PIXEL = 5;

type Decoder = Parameters<typeof registerDecoder>[0];
type VideoDecoderClass = Extract<Decoder, typeof CustomVideoDecoder>;

declare global {
  /** Lo que `hevc-decoder.js` necesita de Mediabunny, que ya viaja con la app. */
  var mediabunnyForHevc: { CustomVideoDecoder: unknown; VideoSample: unknown; registerDecoder: (decoder: VideoDecoderClass) => void } | undefined;
  var registerHevcDecoder: ((options: { force: boolean }) => Promise<void>) | undefined;
}

/** El decodificador propio es lento: solo actúa durante una conversión y nunca sustituye al del móvil. */
let converting = 0;
let loading: Promise<void> | null = null;

function loadDecoder(): Promise<void> {
  loading ??= (async () => {
    globalThis.mediabunnyForHevc = {
      CustomVideoDecoder,
      VideoSample,
      registerDecoder(Plugin) {
        // @ts-expect-error La clase concreta llega de fuera y TypeScript solo ve la abstracta.
        registerDecoder(class extends Plugin {
          static supports(...args: Parameters<VideoDecoderClass['supports']>) {
            return converting > 0 && Plugin.supports(...args);
          }
        });
      },
    };
    await loadScript('hevc-decoder.js');
    await globalThis.registerHevcDecoder?.({ force: true });
  })().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

/**
 * Convierte en este mismo dispositivo un vídeo HEVC que el navegador no sabe leer.
 * Decodifica con un programa incluido en la app y codifica con el sistema. El sonido se copia tal cual.
 */
export async function adapt(uri: string, options: TaskOptions): Promise<string> {
  await loadDecoder();
  throwIfCancelled(options.signal);
  converting++;
  const input = open(uri);
  let stop: (() => void) | null = null;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new EngineError('undecodable', 'es una variante de HEVC que no se puede convertir');
    const size = await trackSize(track, LONGEST);
    const width = size.width - (size.width % 2);
    const height = size.height - (size.height % 2);
    const bitrate = Math.round(width * height * BITS_PER_PIXEL);
    const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width, height, bitrate });
    if (!codec) throw new EngineError('no-encoder', 'este navegador no puede codificar vídeo');
    const { canvas, ctx } = makeCanvas(width, height);
    const target = new BufferTarget();
    const conversion = await Conversion.init({
      input,
      output: new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }),
      showWarnings: false,
      video: (_, n) =>
        n > 1
          ? { discard: true }
          : {
              width,
              height,
              fit: 'fill',
              codec,
              bitrate,
              keyFrameInterval: 1,
              forceTranscode: true,
              // Al pasar por el lienzo, un vídeo HDR queda en colores normales, como en el resto de la app.
              process: (sample) => {
                sample.draw(ctx, 0, 0, width, height);
                return canvas;
              },
              processedWidth: width,
              processedHeight: height,
            },
      audio: (_, n) => (n > 1 ? { discard: true } : {}),
    });
    if (!conversion.isValid) throw new EngineError('failed', 'este navegador no puede convertirlo');
    conversion.onProgress = (fraction) => options.onProgress?.(fraction);
    stop = () => void conversion.cancel();
    options.signal?.addEventListener('abort', stop);
    throwIfCancelled(options.signal);
    await conversion.execute();
    if (!target.buffer) throw new EngineError('failed', 'la conversión no ha producido ningún archivo');
    return registerBlob(new Blob([target.buffer], { type: 'video/mp4' }));
  } catch (error) {
    if (error instanceof ConversionCanceledError) throw new EngineError('cancelled', 'Cancelado');
    throw error;
  } finally {
    if (stop) options.signal?.removeEventListener('abort', stop);
    input.dispose();
    converting--;
  }
}
