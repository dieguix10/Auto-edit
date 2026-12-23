import { create } from 'zustand';

import type { FrameRate, OutputFormat, Quality, Resolution } from '@/core/types';

import { readJson, writeJsonSoon } from './storage';

export interface Preferences {
  format: OutputFormat;
  resolution: Exclude<Resolution, '2160p'>;
  fps: FrameRate;
  quality: Quality;
}

const KEY = 'autocut.preferences.v1';
const defaults: Preferences = { format: '9:16', resolution: '1080p', fps: 30, quality: 'normal' };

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
      const { format, resolution, fps, quality } = get();
      return { format, resolution, fps, quality };
    });
  },
}));
