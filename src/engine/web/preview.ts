import { CanvasSink, VideoSampleSink, type Input } from 'mediabunny';

import { note } from '@/core/diary';
import { sceneAt, sourceAt, type Layer, type Scene, type Shot } from '@/core/scene';
import { clipOffsets } from '@/core/timeline';

import type { Montage } from '../types';
import { loadOverlayFonts, Overlay } from './overlay';
import { createPainter, type Painter, type Picture } from './painter';
import { Mixer } from './sound';
import { makeCanvas, open, photoBitmap, trackSize, videoTrack } from './source';

const SECTION = 4;
/** Lado mayor al que se decodifica en marcha: nítido en un móvil y rápido de leer. */
const LONGEST = 1280;
/** En pausa no hay prisa y sí tiempo de fijarse, sobre todo con zoom. */
const LONGEST_STILL = 1920;
const QUEUE = 5;
/** Segundos de antelación con los que se prepara el plano siguiente. */
const AHEAD = 1.6;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Imágenes por segundo que se preparan. Un vídeo a 60 se decodifica entero, pero dibujar la mitad cuesta la mitad. */
const RATE = 30;
/** Si el móvil no llega a dibujar esta parte de las imágenes, se reduce el tamaño del lienzo. */
const TIGHT = 1 / 22;

interface Ready {
  canvas: HTMLCanvasElement;
  timestamp: number;
}

/** Lee un plano hacia delante con unos pocos fotogramas de reserva. */
class Feed {
  private queue: Ready[] = [];
  private current: Ready | null = null;
  private input: Input | null = null;
  private closed = false;
  private roomLeft: (() => void) | null = null;
  readonly ready: Promise<void>;

  constructor(
    private readonly shot: Shot,
    /** Segundos desde el principio del plano. */
    private readonly from: number,
  ) {
    let first = () => {};
    this.ready = new Promise((resolve) => (first = resolve));
    void this.run(first).catch(() => {}).finally(first);
  }

  private async run(first: () => void): Promise<void> {
    this.input = open(this.shot.uri);
    try {
      const track = await videoTrack(this.input);
      const { width, height } = await trackSize(track, LONGEST);
      const canvases = Array.from({ length: QUEUE + 3 }, () => makeCanvas(width, height));
      const moments = this.moments();
      let wanted = moments.next();
      let drawn = 0;
      for await (const sample of new VideoSampleSink(track).samples(wanted.value ?? 0)) {
        if (this.closed || wanted.done) {
          sample.close();
          return;
        }
        const { timestamp } = sample;
        while (!wanted.done && wanted.value < timestamp - 1e-3) wanted = moments.next();
        // Solo se dibuja si le toca salir en pantalla: decodificar es rápido, copiar la imagen no.
        if (drawn > 0 && !wanted.done && wanted.value >= timestamp + Math.max(sample.duration, 1 / 240)) {
          sample.close();
          continue;
        }
        const { canvas, ctx } = canvases[drawn++ % canvases.length];
        sample.draw(ctx, 0, 0, width, height);
        sample.close();
        this.queue.push({ canvas, timestamp });
        first();
        while (this.queue.length >= QUEUE && !this.closed) await new Promise<void>((resolve) => (this.roomLeft = resolve));
      }
    } finally {
      this.input?.dispose();
    }
  }

  /** Los instantes del original que se van a ver, con su cámara lenta o rápida. */
  private *moments(): Generator<number> {
    const { shot, from } = this;
    // Una transición sigue enseñando el plano un poco más allá de su final.
    for (let k = 0; from + k / RATE < shot.duration + 3; k++) yield Math.max(0, sourceAt(shot, from + k / RATE));
  }

  /** Último fotograma cuyo instante ya ha llegado. */
  at(source: number): Ready | null {
    while (this.queue.length && (this.queue[0].timestamp <= source + 0.004 || !this.current)) this.current = this.queue.shift()!;
    this.roomLeft?.();
    return this.current;
  }

  /** Segundos que lleva de retraso respecto a lo que habría que enseñar. */
  lag(source: number): number {
    return this.current && this.queue.length === 0 ? source - this.current.timestamp : 0;
  }

  close(): void {
    this.closed = true;
    this.roomLeft?.();
  }
}

/** Busca fotogramas sueltos para cuando el montaje está en pausa. */
class Stills {
  private readonly open = new Map<string, { input: Input; sink: Promise<CanvasSink> }>();
  private readonly recent = new Map<string, Picture | null>();

  async get(shot: Shot, source: number): Promise<Picture | null> {
    if (!shot.uri) return null;
    const key = `${shot.uri}@${shot.kind === 'photo' ? 0 : Math.round(source * 60)}`;
    const known = this.recent.get(key);
    if (known !== undefined) return known;
    const picture = shot.kind === 'photo' ? await this.photo(shot.uri, key) : await this.frame(shot.uri, source, key);
    this.recent.set(key, picture);
    while (this.recent.size > 8) this.recent.delete(this.recent.keys().next().value as string);
    return picture;
  }

  private async photo(uri: string, key: string): Promise<Picture> {
    const image = await photoBitmap(uri, LONGEST_STILL);
    return { key, image, width: image.width, height: image.height };
  }

  private async frame(uri: string, source: number, key: string): Promise<Picture | null> {
    let entry = this.open.get(uri);
    if (!entry) {
      const input = open(uri);
      entry = {
        input,
        sink: videoTrack(input).then(async (track) => new CanvasSink(track, { ...(await trackSize(track, LONGEST_STILL)), fit: 'fill' })),
      };
      this.open.set(uri, entry);
      while (this.open.size > 3) {
        const [oldest, { input: old }] = this.open.entries().next().value!;
        this.open.delete(oldest);
        old.dispose();
      }
    }
    const frame = await (await entry.sink).getCanvas(Math.max(0, source));
    return frame && { key, image: frame.canvas, width: frame.canvas.width, height: frame.canvas.height };
  }

  dispose(): void {
    this.open.forEach(({ input }) => input.dispose());
    this.open.clear();
    this.recent.clear();
  }
}

let speaker: AudioContext | null = null;
function audioContext(): AudioContext | null {
  if (!speaker && typeof AudioContext !== 'undefined') {
    speaker = new AudioContext({ latencyHint: 'playback' });
    // En iPhone, sin esto el interruptor de silencio también callaría el montaje.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
  }
  return speaker;
}

interface Listener {
  onTime: (time: number) => void;
  onPlaying: (playing: boolean) => void;
  onCanvas: (canvas: HTMLCanvasElement) => void;
}

/**
 * Reproduce un montaje sin exportarlo. Dibuja con el mismo compositor y la misma mezcla que la
 * exportación, y el reloj lo marca el sonido: si la imagen se retrasa, salta fotogramas, no se desincroniza.
 */
export class Preview {
  private montage: Montage | null = null;
  private offsets: number[] = [];
  private total = 0;
  private time = 0;
  private playing = false;
  private run = 0;
  private painter: Painter | null = null;
  private overlay: Overlay | null = null;
  private size = { width: 0, height: 0 };
  /** Parte del tamaño a la que se dibuja. Baja sola si el móvil no llega. */
  private detail = 1;
  private readonly feeds = new Map<number, Feed>();
  private readonly photos = new Map<number, Picture>();
  private readonly stills = new Stills();
  private mixer: Mixer | null = null;
  private sections = new Map<number, Promise<AudioBuffer>>();
  private nodes: AudioBufferSourceNode[] = [];
  private muted = false;
  private clock: () => number = () => 0;
  private drawing = false;
  private again = false;
  private soundKey = '';
  private shotKey = '';
  private restart: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly listener: Listener) {
    void loadOverlayFonts().then(() => {
      this.overlay?.refresh();
      this.still();
    });
  }

  resize(width: number, height: number): void {
    if (width === this.size.width && height === this.size.height) return;
    this.size = { width, height };
    this.makePainter();
    this.still();
  }

  private makePainter(): void {
    const width = Math.round((this.size.width * this.detail) / 2) * 2;
    const height = Math.round((this.size.height * this.detail) / 2) * 2;
    this.painter?.dispose();
    this.painter = createPainter(width, height);
    this.overlay?.dispose();
    this.overlay = new Overlay(width, height);
    if (this.montage) {
      this.painter.setLook(this.montage);
      this.loadImages();
    }
    this.listener.onCanvas(this.painter.canvas);
  }

  private loadImages(): void {
    const { overlay, montage } = this;
    if (!overlay || !montage || Object.keys(montage.images).length === 0) return;
    void overlay.load(montage.images).then(
      () => this.overlay === overlay && this.still(),
      () => {},
    );
  }

  setMontage(montage: Montage): void {
    const shotKey = JSON.stringify(montage.shots.map((s) => [s.uri, s.start, s.duration, s.speed, s.ramp]));
    const soundKey = JSON.stringify([shotKey, montage.shots.map((s) => [s.volume, s.in, s.out]), montage.music, montage.duck, montage.cues, montage.cueLevel, montage.ambience, montage.voice]);
    const shotsChanged = shotKey !== this.shotKey;
    const soundChanged = soundKey !== this.soundKey;
    this.shotKey = shotKey;
    this.soundKey = soundKey;
    this.montage = montage;
    this.offsets = clipOffsets(montage.shots);
    this.total = montage.shots.reduce((sum, s) => sum + s.duration, 0);
    this.time = Math.min(this.time, this.total);
    this.painter?.setLook(montage);
    this.loadImages();
    if (soundChanged) {
      this.mixer?.dispose();
      this.mixer = new Mixer(montage);
      this.sections.clear();
    }
    if (!this.playing) {
      this.still();
    } else if (shotsChanged || soundChanged) {
      // Al arrastrar un control llegan muchos cambios seguidos: se espera a que pare.
      clearTimeout(this.restart);
      this.restart = setTimeout(() => {
        if (!this.playing) return;
        this.halt();
        this.play(this.muted);
      }, 220);
    }
  }

  private scene(t: number, still: boolean): Scene | null {
    const m = this.montage;
    return m && sceneAt(m, this.offsets, t, still);
  }

  // --- en pausa ---

  seek(time: number): void {
    // En pausa no se recorta al total: al alargar un clip, el montaje nuevo llega un instante después.
    this.time = Math.max(0, this.playing ? Math.min(this.total, time) : time);
    if (this.playing) {
      this.halt();
      this.play(this.muted);
    } else {
      this.still();
    }
  }

  /** Dibuja el instante actual. Si se pide otro mientras busca el fotograma, solo llega el último. */
  private still(): void {
    this.again = true;
    if (this.drawing || this.playing) return;
    this.drawing = true;
    void (async () => {
      while (this.again) {
        this.again = false;
        const { montage, time } = this;
        // Justo antes del final se ve el último fotograma, y no el negro que vendría después.
        const scene = this.scene(Math.min(time, Math.max(0, this.total - 0.04)), true);
        if (!montage || !scene || this.playing) continue;
        const picture = await this.stills.get(montage.shots[scene.layer.index], scene.layer.source).catch(() => null);
        if (!this.playing && this.montage === montage) this.paint(scene, picture, null, time);
      }
      this.drawing = false;
    })();
  }

  private paint(scene: Scene, main: Picture | null, under: Picture | null, time: number): void {
    if (!this.painter || !this.overlay || !this.montage) return;
    if (this.painter.lost) this.makePainter();
    this.painter.draw({ scene, main, under, overlay: this.overlay.draw(scene, this.montage, time), time });
  }

  // --- en marcha ---

  /** En silencio se usa al grabar la voz: si no, el micrófono recogería el montaje. */
  play(muted = false): void {
    this.muted = muted;
    if (this.playing || !this.montage || this.total === 0) return;
    if (this.time >= this.total - 0.05) this.time = 0;
    this.playing = true;
    this.listener.onPlaying(true);
    const run = ++this.run;
    const context = audioContext();
    // Tiene que pedirse dentro del toque del usuario; después el navegador ya no lo permite.
    void context?.resume();
    void this.start(run, context);
  }

  private async start(run: number, context: AudioContext | null): Promise<void> {
    const from = this.time;
    const alive = () => this.playing && run === this.run;
    const first = this.scene(from, false);
    const sound = context ? this.section(Math.floor(from / SECTION)) : null;
    if (first) {
      this.prepare(first.layer);
      // Se espera a la primera imagen y al primer sonido, pero nunca para siempre.
      await Promise.race([Promise.all([this.feeds.get(first.layer.index)?.ready, sound?.catch(() => null)]), wait(4000)]);
    }
    if (!alive()) return;
    if (context && context.state === 'running') {
      const zero = context.currentTime + 0.06 - from;
      const latency = Math.min(0.4, context.outputLatency || context.baseLatency || 0);
      this.clock = () => Math.max(from, context.currentTime - zero - latency);
      void this.feedSound(context, zero, from, alive);
      // Un dispositivo sin salida de sonido puede tener el reloj parado.
      const before = context.currentTime;
      setTimeout(() => {
        if (alive() && context.currentTime === before) this.useWallClock(from);
      }, 400);
    } else {
      this.useWallClock(from);
    }
    let before = 0;
    let pace = 0;
    let slow = 0;
    const tick = (now: number) => {
      if (!alive()) return;
      // Una parada suelta, como al entrar un plano, no cuenta.
      if (before && now - before < 250) pace += ((now - before) / 1000 - pace) * 0.1;
      before = now;
      slow = pace > TIGHT ? slow + 1 : 0;
      if (slow > 20 && this.detail > 0.5) {
        this.detail -= 0.25;
        slow = pace = 0;
        note(`Vista previa al ${this.detail * 100} % para que vaya fluida`);
        this.makePainter();
      }
      this.time = Math.min(this.total, this.clock());
      if (this.time >= this.total - 0.005) {
        this.time = this.total;
        this.listener.onTime(this.total);
        this.pause();
        return;
      }
      this.frame();
      this.listener.onTime(this.time);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private useWallClock(from: number): void {
    const zero = performance.now() / 1000 - from;
    this.clock = () => performance.now() / 1000 - zero;
  }

  private section(index: number): Promise<AudioBuffer> {
    let loading = this.sections.get(index);
    if (!loading) {
      const start = index * SECTION;
      loading = this.mixer!.section(start, Math.max(0.05, Math.min(SECTION, this.total - start)));
      this.sections.set(index, loading);
      while (this.sections.size > 6) this.sections.delete(this.sections.keys().next().value as number);
    }
    return loading;
  }

  /** Va encolando la mezcla con un tramo de ventaja. */
  private async feedSound(context: AudioContext, zero: number, from: number, alive: () => boolean): Promise<void> {
    for (let i = Math.floor(from / SECTION); i * SECTION < this.total; i++) {
      const buffer = await this.section(i).catch(() => null);
      if (!alive()) return;
      if (buffer) {
        const node = context.createBufferSource();
        node.buffer = buffer;
        if (!this.muted) node.connect(context.destination);
        const at = zero + i * SECTION;
        const late = Math.max(0, context.currentTime - at, from - i * SECTION);
        if (late < buffer.duration) node.start(Math.max(context.currentTime, at + late), late);
        this.nodes.push(node);
        node.onended = () => (this.nodes = this.nodes.filter((n) => n !== node));
      }
      while (alive() && this.clock() < (i - 0.5) * SECTION) await wait(200);
    }
  }

  private prepare(layer: Layer): void {
    const shot = this.montage?.shots[layer.index];
    if (!shot?.uri) return;
    if (shot.kind === 'photo') {
      if (!this.photos.has(layer.index)) {
        void this.stills.get(shot, 0).then(
          (p) => p && this.photos.set(layer.index, p),
          () => {},
        );
      }
    } else if (!this.feeds.has(layer.index)) {
      this.feeds.set(layer.index, new Feed(shot, layer.local));
    }
  }

  private picture(layer: Layer): Picture | null {
    this.prepare(layer);
    const { index, source } = layer;
    const photo = this.photos.get(index);
    if (photo) return photo;
    const feed = this.feeds.get(index);
    const frame = feed?.at(source);
    if (feed && feed.lag(source) > 1) {
      // El móvil no da abasto: se salta hasta el punto actual en vez de acumular retraso.
      feed.close();
      this.feeds.set(index, new Feed(this.montage!.shots[index], layer.local + 0.2));
    }
    return frame ? { key: `${index}:${frame.timestamp}`, image: frame.canvas, width: frame.canvas.width, height: frame.canvas.height } : null;
  }

  private frame(): void {
    const scene = this.scene(this.time, false);
    if (!scene) return;
    const { index } = scene.layer;
    const main = this.picture(scene.layer);
    const under = scene.under ? this.picture(scene.under) : null;
    // Mientras llega el primer fotograma de un plano se mantiene lo que hubiera en pantalla.
    if (main || !this.montage?.shots[index].uri) this.paint(scene, main, under, this.time);
    const next = index + 1;
    if (next < this.offsets.length && this.offsets[next] - this.time < AHEAD) {
      const upcoming = this.scene(this.offsets[next], false);
      if (upcoming) this.prepare(upcoming.layer);
    }
    for (const [i, feed] of this.feeds) {
      if (i < index && i !== scene.under?.index) {
        feed.close();
        this.feeds.delete(i);
      }
    }
  }

  private halt(): void {
    this.playing = false;
    this.run++;
    for (const node of this.nodes) {
      node.onended = null;
      node.stop();
    }
    this.nodes = [];
    this.feeds.forEach((f) => f.close());
    this.feeds.clear();
    this.photos.clear();
  }

  pause(): void {
    if (!this.playing) return;
    clearTimeout(this.restart);
    this.halt();
    this.listener.onPlaying(false);
    this.still();
  }

  dispose(): void {
    clearTimeout(this.restart);
    this.halt();
    this.stills.dispose();
    this.mixer?.dispose();
    this.painter?.dispose();
    this.painter = null;
    this.overlay?.dispose();
    this.overlay = null;
    this.montage = null;
  }
}
