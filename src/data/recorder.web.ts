import type { Recording } from './recorder';

export type { Recording } from './recorder';

export const canRecord = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

const TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

type AudioSession = { type: string };
const session = () => (navigator as { audioSession?: AudioSession }).audioSession;

/** Pide el micrófono y empieza a grabar. Lo grabado se queda en el dispositivo. */
export async function startRecording(): Promise<Recording> {
  const audio = session();
  const before = audio?.type;
  // En iPhone, el modo de solo reproducción no deja abrir el micrófono.
  if (audio) audio.type = 'play-and-record';
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (error) {
    if (audio && before) audio.type = before;
    const denied = (error as DOMException)?.name === 'NotAllowedError';
    throw new Error(denied ? 'No hay permiso para usar el micrófono. Actívalo en los ajustes del navegador para esta web.' : 'No se ha podido abrir el micrófono.');
  }
  const context = new AudioContext();
  const meter = context.createAnalyser();
  meter.fftSize = 512;
  context.createMediaStreamSource(stream).connect(meter);
  const wave = new Float32Array(meter.fftSize);

  const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : null), audioBitsPerSecond: 128_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = ({ data }) => data.size > 0 && parts.push(data);
  const ended = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  recorder.start(1000);

  const close = () => {
    stream.getTracks().forEach((t) => t.stop());
    void context.close().catch(() => {});
    if (audio && before) audio.type = before === 'auto' ? 'playback' : before;
  };
  return {
    level() {
      meter.getFloatTimeDomainData(wave);
      let sum = 0;
      for (const v of wave) sum += v * v;
      return Math.min(1, Math.sqrt(sum / wave.length) * 5);
    },
    cancel() {
      if (recorder.state !== 'inactive') recorder.stop();
      close();
    },
    async stop() {
      if (recorder.state !== 'inactive') recorder.stop();
      await ended;
      close();
      const file = new Blob(parts, { type: recorder.mimeType || mimeType });
      if (file.size === 0) return null;
      // La duración que declara el archivo no es de fiar: se mide el sonido.
      const { duration } = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await file.arrayBuffer());
      return duration > 0.2 ? { file, duration } : null;
    },
  };
}
