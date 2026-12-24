import { create } from 'zustand';

import { learn, NO_TASTE, type Taste } from '@/core/taste';
import type { Clip } from '@/core/types';

import { readJson, writeJsonSoon } from './storage';

const KEY = 'autocut.taste.v1';

interface State {
  taste: Taste;
  /** Se puede apagar; al hacerlo se deja de aprender y de usar lo aprendido. */
  enabled: boolean;
  load: () => Promise<void>;
  /** Compara lo propuesto con lo que se ha exportado. */
  learn: (proposal: Clip[], final: Clip[]) => void;
  setEnabled: (enabled: boolean) => void;
  forget: () => void;
}

/** Costumbres de edición. Solo recuentos, guardados en el dispositivo. */
export const useTaste = create<State>((set, get) => {
  const commit = (patch: Partial<Pick<State, 'taste' | 'enabled'>>) => {
    set(patch);
    writeJsonSoon(KEY, () => ({ taste: get().taste, enabled: get().enabled }));
  };
  return {
    taste: NO_TASTE,
    enabled: true,
    load: async () => {
      const saved = await readJson<{ taste: Taste; enabled: boolean }>(KEY);
      if (saved?.taste) set({ taste: { ...NO_TASTE, ...saved.taste }, enabled: saved.enabled !== false });
    },
    learn: (proposal, final) => {
      if (get().enabled) commit({ taste: learn(get().taste, proposal, final) });
    },
    setEnabled: (enabled) => commit({ enabled }),
    forget: () => commit({ taste: NO_TASTE }),
  };
});

/** Lo que debe usar el editor automático ahora mismo. */
export function currentTaste(): Taste | null {
  const { taste, enabled } = useTaste.getState();
  return enabled ? taste : null;
}
