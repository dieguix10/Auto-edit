import type { AmbienceId, SfxId } from '@/core/types';

/** La app nativa todavía no mezcla sonidos. */
export function playSfx(_id: SfxId, _volume = 1): void {}
export function playAmbience(_id: AmbienceId, _volume = 1): void {}
export function stopSoundTest(): void {}
