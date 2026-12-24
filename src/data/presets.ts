import { create } from 'zustand';

import { createId } from '@/core/id';
import { upgradeSettings } from '@/core/styles';
import type { EditSettings } from '@/core/types';

import { readJson, writeJsonSoon } from './storage';

export interface Preset {
  id: string;
  name: string;
  settings: EditSettings;
}

const KEY = 'autocut.presets.v1';

interface State {
  presets: Preset[];
  load: () => Promise<void>;
  save: (name: string, settings: EditSettings) => void;
  remove: (id: string) => void;
}

/** Estilos propios: una combinación de ajustes guardada para otros proyectos. */
export const usePresets = create<State>((set, get) => {
  const commit = (presets: Preset[]) => {
    set({ presets });
    writeJsonSoon(KEY, () => get().presets);
  };
  return {
    presets: [],
    load: async () => {
      const saved = (await readJson<Preset[]>(KEY)) ?? [];
      set({ presets: saved.map((p) => ({ ...p, settings: upgradeSettings(p.settings) })) });
    },
    save: (name, settings) => {
      // La música, la LUT y las imágenes importadas son archivos de ese proyecto: no viajan con el estilo.
      // Tampoco la de Log, que depende de cómo se grabó. Del título se conserva la letra, no el texto.
      const own = { ...settings, title: settings.title && { ...settings.title, text: '' }, overlays: settings.overlays.filter((o) => !o.ref), autoStyle: false, music: settings.music?.ref ? null : settings.music, color: { ...settings.color, lut: null, log: undefined }, seed: 0 };
      commit([{ id: createId('s'), name, settings: own }, ...get().presets]);
    },
    remove: (id) => commit(get().presets.filter((p) => p.id !== id)),
  };
});
