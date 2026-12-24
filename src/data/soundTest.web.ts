import { ambience, sfx, type Stereo } from '@/core/sfx';
import type { AmbienceId, SfxId } from '@/core/types';

let context: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;

function play(make: (rate: number) => Stereo, volume: number, seconds?: number): void {
  stopSoundTest();
  context ??= new AudioContext();
  void context.resume();
  const sound = make(context.sampleRate);
  const buffer = context.createBuffer(2, sound[0].length, context.sampleRate);
  sound.forEach((channel, c) => buffer.getChannelData(c).set(channel));
  const node = context.createBufferSource();
  node.buffer = buffer;
  const gain = context.createGain();
  const now = context.currentTime;
  const length = Math.min(buffer.duration, seconds ?? Infinity);
  gain.gain.setValueAtTime(volume, now);
  if (seconds) {
    gain.gain.setValueAtTime(volume, now + length - 0.6);
    gain.gain.linearRampToValueAtTime(0, now + length);
  }
  node.connect(gain).connect(context.destination);
  node.start(now, 0, length);
  playing = node;
}

/** Deja oír un sonido suelto al elegirlo. */
export const playSfx = (id: SfxId, volume = 1) => play((rate) => sfx(id, rate).sound, volume);
export const playAmbience = (id: AmbienceId, volume = 1) => play((rate) => ambience(id, rate), volume, 4);

export function stopSoundTest(): void {
  playing?.stop();
  playing = null;
}
