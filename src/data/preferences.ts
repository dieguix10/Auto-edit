import { create } from 'zustand';

import type { FrameRate, OutputFormat, Quality, Resolution } from '@/core/types';

import { readJson, writeJsonSoon } from './storage';

export interface Preferences {
  format: OutputFormat;
  resolution: Exclude<Resolution, '2160p'>;
  fps: FrameRate;
  quality: Quality;
  /** Ya ha recortado alguna vez en la línea de tiempo: no hace falta explicarle cómo. */
  knowsTimeline: boolean;
  /** Ya ha mantenido pulsada una foto para ver la original. */
  knowsPhoto: boolean;
  /** Con qué se abre la portada: lo último que se usó. */
  home: 'video' | 'photos';
}

const KEY = 'autocut.preferences.v1';
const defaults: Preferences = { format: '9:16', resolution: '1080p', fps: 30, quality: 'normal', knowsTimeline: false, knowsPhoto: false, home: 'video' };

interface State extends Preferences {
  load: () => Promise<void>;
  set: (patch: Partial<Preferences>) => void;
}

export const usePreferences = create<State>((set, get) => ({
  ...defaults,
  load: async () => set({ ...defaults, ...(await readJson<Preferences>(KEY)) }),
  set: (patch) => {
    set(patch);
    writeJsonSoon(KEY, () => {
      const { format, resolution, fps, quality, knowsTimeline, knowsPhoto, home } = get();
      return { format, resolution, fps, quality, knowsTimeline, knowsPhoto, home };
    });
  },
}));
