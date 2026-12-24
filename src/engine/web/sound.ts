import { AudioBufferSink, type Input } from 'mediabunny';

import { detectBeat, findDrop, MIN_CONFIDENCE } from '@/core/beat';
import { rampSpeed } from '@/core/ramp';
import { sourceAt, type Shot } from '@/core/scene';
import { ambience, sfx, type Stereo } from '@/core/sfx';
import { DUCK_STEP } from '@/core/sound';
import { clipOffsets } from '@/core/timeline';

import { EngineError, type Montage, type MusicInfo } from '../types';
import { blobOf, open } from './source';

export const SAMPLE_RATE = 48000;
/** Sin un fundido mínimo, cada corte suena como un chasquido. */
const DECLICK = 0.008;
const MUSIC_OUT = 1.6;
/** Volumen al que queda lo demás mientras se narra. */
const UNDER_VOICE = 0.28;
/** Sin decodificador por partes hay que leer el archivo entero; por encima de esto, un móvil se queda sin memoria. */
export const MAX_WHOLE_FILE = 300e6;

/** Canciones ya decodificadas. Una de cuatro minutos ocupa unos 90 MB, así que se guardan pocas. */
const songs = new Map<string, Promise<AudioBuffer>>();

export async function decodeWhole(blob: Blob): Promise<AudioBuffer> {
  return new OfflineAudioContext(2, 1, SAMPLE_RATE).decodeAudioData(await blob.arrayBuffer());
}

export function toMono(buffer: AudioBuffer): Float32Array {
  const first = buffer.getChannelData(0);
  if (buffer.numberOfChannels === 1) return first;
  const second = buffer.getChannelData(1);
  return Float32Array.from(first, (v, i) => (v + second[i]) / 2);
}

async function song(uri: string): Promise<AudioBuffer> {
  const known = songs.get(uri);
  if (known) return known;
  const loading = (async () => {
    const local = uri.startsWith('blob:') ? blobOf(uri) : null;
    if (local) return decodeWhole(local);
    const response = await fetch(uri);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return decodeWhole(await response.blob());
  })();
  loading.catch(() => songs.delete(uri));
  while (songs.size >= 2) songs.delete(songs.keys().next().value as string);
  songs.set(uri, loading);
  return loading;
}

export async function readMusic(uri: string): Promise<MusicInfo> {
  let buffer: AudioBuffer;
  try {
    buffer = await song(uri);
  } catch {
    throw new EngineError('unreadable', 'Este navegador no puede leer ese archivo de sonido. Prueba con MP3 o M4A.');
  }
  // A 12 kHz se distingue igual el pulso y se tarda cuatro veces menos.
  const factor = 4;
  const mono = toMono(buffer);
  const length = Math.floor(Math.min(mono.length, 240 * SAMPLE_RATE) / factor);
  const small = new Float32Array(length);
  for (let i = 0; i < length; i++) small[i] = (mono[i * factor] + mono[i * factor + 1] + mono[i * factor + 2] + mono[i * factor + 3]) / 4;
  const rate = SAMPLE_RATE / factor;
  // Con un minuto basta para el pulso; para el momento fuerte hace falta la canción entera.
  const beat = detectBeat(small.subarray(0, 60 * rate), rate);
  const clear = beat != null && beat.confidence >= MIN_CONFIDENCE;
  return { duration: buffer.duration, bpm: clear ? beat.bpm : null, offset: clear ? beat.offset : 0, drop: clear ? findDrop(small, rate, beat.bpm, beat.offset) : null };
}

type Point = [time: number, value: number];

function valueAt(points: Point[], t: number): number {
  let i = 0;
  while (i < points.length - 1 && points[i + 1][0] <= t) i++;
  const [t0, v0] = points[i];
  const next = points[i + 1];
  if (!next || t <= t0) return v0;
  return v0 + ((next[1] - v0) * (t - t0)) / (next[0] - t0);
}

/** Aplica al volumen el trozo de una curva que cae entre `from` y `to`. */
function automate(param: AudioParam, points: Point[], from: number, to: number, shift: number): void {
  param.setValueAtTime(valueAt(points, from), Math.max(0, from - shift));
  for (const [t, v] of points) if (t > from && t < to) param.linearRampToValueAtTime(v, t - shift);
  param.linearRampToValueAtTime(valueAt(points, to), to - shift);
}

function toBuffer(context: BaseAudioContext, sound: Stereo): AudioBuffer {
  const buffer = context.createBuffer(2, sound[0].length, SAMPLE_RATE);
  sound.forEach((channel, c) => buffer.getChannelData(c).set(channel));
  return buffer;
}

interface Joined {
  buffer: AudioBuffer;
  /** Segundo del archivo en el que empieza. */
  from: number;
}

/** Junta los trozos decodificados en uno solo. Con velocidad variable, sueltos dejarían huecos entre ellos. */
async function join(context: BaseAudioContext, parts: AsyncIterable<{ buffer: AudioBuffer; timestamp: number }>, from: number, to: number): Promise<Joined | null> {
  let out: AudioBuffer | null = null;
  for await (const { buffer, timestamp } of parts) {
    out ??= context.createBuffer(2, Math.ceil((to - from + 0.1) * buffer.sampleRate), buffer.sampleRate);
    const at = Math.round((timestamp - from) * out.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)).subarray(Math.max(0, -at));
      const room = out.length - Math.max(0, at);
      if (room > 0) out.getChannelData(c).set(data.subarray(0, room), Math.max(0, at));
    }
  }
  return out && { buffer: out, from };
}

/** Mezcla el sonido de un montaje por tramos: así un vídeo largo no ocupa toda la memoria. */
export class Mixer {
  readonly warnings = new Set<string>();
  private readonly offsets: number[];
  private readonly total: number;
  private readonly inputs = new Map<string, Input>();
  private readonly wholes = new Map<string, Promise<Joined | null>>();

  constructor(private readonly montage: Montage) {
    this.offsets = clipOffsets(montage.shots);
    this.total = montage.shots.reduce((sum, s) => sum + s.duration, 0);
  }

  dispose(): void {
    this.inputs.forEach((input) => input.dispose());
    this.inputs.clear();
    this.wholes.clear();
  }

  async section(from: number, duration: number): Promise<AudioBuffer> {
    const context = new OfflineAudioContext(2, Math.max(1, Math.round(duration * SAMPLE_RATE)), SAMPLE_RATE);
    const to = from + duration;
    // Mientras se narra, la música y el sonido original bajan juntos.
    const bed = context.createGain();
    bed.connect(context.destination);
    if (this.montage.voice.length > 0) automate(bed.gain, this.underVoice(), from, to, from);
    await this.addVoice(context, from, to);
    await this.addMusic(context, bed, from, to);
    this.addAmbience(context, from, to);
    this.addCues(context, from, to);
    for (const [i, shot] of this.montage.shots.entries()) {
      const start = this.offsets[i];
      if (shot.kind === 'photo' || !shot.uri || shot.volume <= 0 || start >= to || start + shot.duration <= from) continue;
      await this.addShot(context, bed, shot, start, from, to);
    }
    const mix = await context.startRendering();
    for (let c = 0; c < mix.numberOfChannels; c++) limit(mix.getChannelData(c));
    return mix;
  }

  private underVoice(): Point[] {
    const points: Point[] = [[0, 1]];
    for (const { start, duration, volume } of [...this.montage.voice].sort((a, b) => a.start - b.start)) {
      if (volume <= 0) continue;
      const last = points[points.length - 1];
      // Dos tomas casi seguidas: no da tiempo a subir y bajar.
      if (points.length > 1 && start - 0.7 <= last[0]) points.splice(-1);
      else points.push([Math.max(last[0], start - 0.25), 1]);
      points.push([Math.max(points[points.length - 1][0], start), UNDER_VOICE], [start + duration, UNDER_VOICE], [start + duration + 0.45, 1]);
    }
    return points;
  }

  private async addVoice(context: OfflineAudioContext, from: number, to: number): Promise<void> {
    for (const take of this.montage.voice) {
      if (take.volume <= 0 || take.start >= to || take.start + take.duration <= from) continue;
      const whole = await this.whole(take.uri);
      if (!whole) {
        this.warnings.add('No se ha podido leer tu grabación de voz.');
        continue;
      }
      const gain = context.createGain();
      const end = take.start + take.duration;
      automate(gain.gain, [[take.start, 0], [take.start + 0.02, take.volume], [end - 0.05, take.volume], [end, 0]], Math.max(from, take.start), Math.min(to, end), from);
      gain.connect(context.destination);
      const node = context.createBufferSource();
      node.buffer = whole.buffer;
      node.connect(gain);
      node.start(Math.max(0, take.start - from), Math.max(0, from - take.start));
      node.stop(Math.min(to, end) - from);
    }
  }

  private async addMusic(context: OfflineAudioContext, bed: AudioNode, from: number, to: number): Promise<void> {
    const { music, duck } = this.montage;
    if (!music || music.volume <= 0 || from >= this.total) return;
    let buffer: AudioBuffer;
    try {
      buffer = await song(music.uri);
    } catch {
      this.warnings.add('No se ha podido cargar la música.');
      return;
    }
    const fade = (t: number) => Math.min(1, music.start > 0.05 ? t / 0.25 : 1, Math.max(0, this.total - t) / Math.min(MUSIC_OUT, this.total / 3));
    const points: Point[] = [];
    for (let i = 0; i * DUCK_STEP <= this.total + DUCK_STEP; i++) {
      const t = i * DUCK_STEP;
      points.push([t, music.volume * (duck?.[Math.min(i, duck.length - 1)] ?? 1) * fade(t)]);
    }
    const gain = context.createGain();
    automate(gain.gain, points, from, to, from);
    gain.connect(bed);
    const length = Math.min(music.duration, buffer.duration);
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.loopEnd = length;
    node.connect(gain);
    node.start(0, (music.start + from) % length);
  }

  private addAmbience(context: OfflineAudioContext, from: number, to: number): void {
    const { ambience: bed } = this.montage;
    if (!bed || from >= this.total) return;
    const gain = context.createGain();
    const fade = Math.min(1, this.total / 4);
    automate(gain.gain, [[0, 0], [fade, bed.volume], [this.total - fade, bed.volume], [this.total, 0]], from, to, from);
    gain.connect(context.destination);
    const node = context.createBufferSource();
    node.buffer = toBuffer(context, ambience(bed.id, SAMPLE_RATE));
    node.loop = true;
    node.connect(gain);
    node.start(0, from % node.buffer.duration);
  }

  private addCues(context: OfflineAudioContext, from: number, to: number): void {
    const { cues, cueLevel } = this.montage;
    if (cueLevel <= 0) return;
    for (const cue of cues) {
      const { sound, hit } = sfx(cue.id, SAMPLE_RATE);
      const start = cue.at - hit;
      const seconds = sound[0].length / SAMPLE_RATE;
      if (start >= to || start + seconds <= from) continue;
      const gain = context.createGain();
      gain.gain.value = cue.gain * cueLevel;
      gain.connect(context.destination);
      const node = context.createBufferSource();
      node.buffer = toBuffer(context, sound);
      node.connect(gain);
      node.start(Math.max(0, start - from), Math.max(0, from - start));
    }
  }

  private async addShot(context: OfflineAudioContext, bed: AudioNode, shot: Shot, offset: number, from: number, to: number): Promise<void> {
    const a = Math.max(0, from - offset);
    const b = Math.min(shot.duration, to - offset);
    const rise = Math.min(Math.max(shot.in, DECLICK), shot.duration / 2);
    const fall = Math.min(Math.max(shot.out, DECLICK), shot.duration / 2);
    const gain = context.createGain();
    automate(
      gain.gain,
      [
        [0, 0],
        [rise, shot.volume],
        [shot.duration - fall, shot.volume],
        [shot.duration, 0],
      ],
      a,
      b,
      from - offset,
    );
    gain.connect(bed);

    const first = sourceAt(shot, a);
    const last = sourceAt(shot, b);
    const play = (buffer: AudioBuffer, timestamp: number) => {
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.playbackRate.value = shot.speed;
      node.connect(gain);
      const late = (timestamp - first) / shot.speed + (offset + a - from);
      const skip = Math.max(0, first - timestamp);
      node.start(Math.max(0, skip > 0 ? offset + a - from : late), skip);
      node.stop(offset + b - from);
    };

    const track = await this.input(shot.uri).getPrimaryAudioTrack();
    if (!track) return;
    if (shot.ramp) {
      const whole = (await track.canDecode()) ? await join(context, new AudioBufferSink(track).buffers(first, last), first, last) : await this.whole(shot.uri);
      if (!whole) return;
      const node = context.createBufferSource();
      node.buffer = whole.buffer;
      // La velocidad cambia dentro del plano, y el sonido la sigue: grave al frenar, agudo al acelerar.
      const steps = Math.max(2, Math.ceil((b - a) * 60));
      const curve = Float32Array.from({ length: steps }, (_, i) => shot.speed * rampSpeed(shot.ramp, (a + ((b - a) * i) / (steps - 1)) / shot.duration));
      node.playbackRate.setValueCurveAtTime(curve, offset + a - from, b - a);
      node.connect(gain);
      node.start(offset + a - from, Math.max(0, first - whole.from));
      node.stop(offset + b - from);
      return;
    }
    if (await track.canDecode()) {
      for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(first, last)) play(buffer, timestamp);
      return;
    }
    const whole = await this.whole(shot.uri);
    if (whole) play(whole.buffer, 0);
    else this.warnings.add('El sonido de algún clip usa un formato que este navegador no lee y ha quedado en silencio.');
  }

  private input(uri: string): Input {
    let input = this.inputs.get(uri);
    if (!input) {
      input = open(uri);
      this.inputs.set(uri, input);
    }
    return input;
  }

  /** Safari anterior a la versión 26 no decodifica sonido por trozos, pero sí un archivo entero. */
  private whole(uri: string): Promise<Joined | null> {
    let loading = this.wholes.get(uri);
    if (!loading) {
      const blob = blobOf(uri);
      loading = blob.size > MAX_WHOLE_FILE ? Promise.resolve(null) : decodeWhole(blob).then((buffer) => ({ buffer, from: 0 }), () => null);
      while (this.wholes.size >= 3) this.wholes.delete(this.wholes.keys().next().value as string);
      this.wholes.set(uri, loading);
    }
    return loading;
  }
}

/** Redondea los picos en lugar de cortarlos. No tiene memoria, así que los tramos empalman sin salto. */
function limit(data: Float32Array): void {
  for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i]);
    if (v > 0.8) data[i] = Math.sign(data[i]) * (0.8 + 0.2 * Math.tanh((v - 0.8) / 0.2));
  }
}
