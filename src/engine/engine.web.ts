import { analyze } from './web/analyze';
import { canColor } from './web/painter';
import { render } from './web/render';
import { readMusic } from './web/sound';
import { open } from './web/source';
import { EngineError, type ProbeResult, type VideoEngine } from './types';

const supported = typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';
const LIMITATION = 'Este navegador no incluye WebCodecs. Usa una versión reciente de Chrome, Edge o Safari para analizar y exportar.';

async function probe(uri: string): Promise<ProbeResult> {
  const input = open(uri);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new EngineError('unreadable', 'El archivo no contiene vídeo.');
    const tags = await input.getMetadataTags().catch(() => null);
    const date = tags?.creationTime ?? tags?.date ?? null;
    return {
      duration: await input.computeDuration(),
      width: await track.getDisplayWidth(),
      height: await track.getDisplayHeight(),
      hasAudio: (await input.getPrimaryAudioTrack()) != null,
      // Algunos editores escriben la fecha cero del formato; no es una fecha de grabación.
      capturedAt: date && date.getFullYear() > 1990 ? date.getTime() : null,
      playable: await track.canDecode(),
      codec: await track.getCodec(),
    };
  } catch (error) {
    if (error instanceof EngineError) throw error;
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
  analyze,
  readMusic,
  render(job, options) {
    if (!supported) return Promise.reject(new EngineError('unavailable', LIMITATION));
    return render(job, options);
  },
};
