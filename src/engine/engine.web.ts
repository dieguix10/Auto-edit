import { VideoSampleSink, type InputVideoTrack } from 'mediabunny';

import { note, noteError } from '@/core/diary';
import { isAppleLog } from '@/core/log';

import { adapt } from './web/adapt';
import { analyze } from './web/analyze';
import { measureLogCast } from './web/logCast';
import { canColor } from './web/painter';
import { canEncode, render, still } from './web/render';
import { readMusic } from './web/sound';
import { open } from './web/source';
import { forgetVoice, transcribe, VOICE_BYTES, voiceReady } from './web/speech';
import { EngineError, type ProbeResult, type VideoEngine } from './types';

const supported = typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';
const LIMITATION = 'Este navegador no incluye WebCodecs. Usa una versión reciente de Chrome, Edge o Safari para analizar y exportar.';

/** Un vídeo del móvil se abre en menos de un segundo. Si no responde, suele estar en la nube y no en el móvil. */
const PATIENCE = 30_000;

/** Espera un resultado con un tope. Si se pasa, decide `onLate`. */
function within<T>(ms: number, work: Promise<T>, onLate: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try {
        resolve(onLate());
      } catch (error) {
        reject(error);
      }
    }, ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Que el navegador diga que puede no basta: hay móviles que aceptan el formato y luego fallan con el primer fotograma. */
async function reads(track: InputVideoTrack): Promise<boolean> {
  if (!(await track.canDecode())) {
    note('El navegador dice que no lee este formato');
    return false;
  }
  const first = new VideoSampleSink(track).getSample(await track.getFirstTimestamp()).then(
    (sample) => {
      sample?.close();
      return true;
    },
    (error) => {
      noteError('Primer fotograma', error);
      return false;
    },
  );
  return within(8000, first, () => {
    note('El primer fotograma no llega');
    return false;
  });
}

async function cadence(track: InputVideoTrack): Promise<{ fps?: number }> {
  const stats = await track.computePacketStats(240, { metadataOnly: true }).catch(() => null);
  const fps = stats?.averagePacketRate ?? 0;
  return fps > 1 && fps < 1000 ? { fps: Math.round(fps * 100) / 100 } : {};
}

function probe(uri: string): Promise<ProbeResult> {
  return within(PATIENCE, inspect(uri), () => {
    throw new EngineError('unreadable', 'el móvil no termina de entregarlo. Si está en la nube, descárgalo antes en la galería');
  });
}

async function inspect(uri: string): Promise<ProbeResult> {
  const input = open(uri);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new EngineError('unreadable', 'El archivo no contiene vídeo.');
    const tags = await input.getMetadataTags().catch(() => null);
    const [width, height] = [await track.getDisplayWidth(), await track.getDisplayHeight()];
    const log = isAppleLog(await track.getColorSpace().catch(() => null));
    const date = tags?.creationTime ?? tags?.date ?? null;
    return {
      duration: await input.computeDuration(),
      width,
      height,
      hasAudio: (await input.getPrimaryAudioTrack()) != null,
      // Algunos editores escriben la fecha cero del formato; no es una fecha de grabación.
      capturedAt: date && date.getFullYear() > 1990 ? date.getTime() : null,
      playable: supported ? await reads(track) : false,
      codec: await track.getCodec(),
      ...(await cadence(track)),
      ...(log ? { log, logCast: supported ? await measureLogCast() : 0 } : null),
      detail: `${(await track.getCodecParameterString().catch(() => null)) ?? 'formato desconocido'}, ${width} × ${height}`,
    };
  } catch (error) {
    noteError('Abrir', error);
    if (error instanceof EngineError) throw error;
    if ((error as DOMException)?.name === 'NotReadableError') {
      throw new EngineError('unreadable', 'el móvil no ha dejado leerlo. Si está en la nube, descárgalo antes en la galería');
    }
    throw new EngineError('unreadable', 'No se ha podido leer el archivo. Puede estar dañado.');
  } finally {
    input.dispose();
  }
}

/** Motor del navegador. Las piezas están en `web/`; aquí solo se presentan bajo el contrato común. */
export const engine: VideoEngine = {
  id: supported ? 'webcodecs' : 'unavailable',
  label: supported ? 'WebCodecs, en este navegador' : 'No disponible',
  limitation: supported ? null : LIMITATION,
  canAnalyze: supported,
  canExport: supported,
  canCompose: supported,
  get canColor() {
    return supported && canColor();
  },
  probe,
  ...(supported ? { adapt } : null),
  ...(supported ? { still, canEncode, speech: { bytes: VOICE_BYTES, ready: voiceReady, forget: forgetVoice, transcribe } } : null),
  analyze,
  readMusic,
  render(job, options) {
    if (!supported) return Promise.reject(new EngineError('unavailable', LIMITATION));
    return render(job, options);
  },
};
