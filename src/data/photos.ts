import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';

import { createId } from '@/core/id';
import { editRefs, NO_EDIT, portable, upgradeEdit } from '@/core/photo/edit';
import type { PhotoEdit } from '@/core/photo/types';

import { deleteFile, importFile } from './mediaStore';
import { writeJsonSoon } from './storage';
import { loadThumbnail } from './useThumbnail';

export interface PhotoDoc {
  id: string;
  name: string;
  ref: string;
  /** Miniatura con los ajustes puestos. Sin ella se enseña la original. */
  cover: string | null;
  width: number;
  height: number;
  size: number;
  takenAt: number | null;
  createdAt: number;
  updatedAt: number;
  edit: PhotoEdit;
}

/** Ajustes guardados con nombre, para usarlos en otras fotos. */
export interface PhotoFilter {
  id: string;
  name: string;
  edit: PhotoEdit;
}

interface Saved {
  photos: Record<string, PhotoDoc>;
  filters: PhotoFilter[];
}

interface State extends Saved {
  ready: boolean;
  /** Ajustes copiados de una foto, para pegarlos en otras. */
  copied: PhotoEdit | null;
  load: () => Promise<boolean>;
  add: (photo: Pick<PhotoDoc, 'name' | 'ref' | 'cover' | 'width' | 'height' | 'size' | 'takenAt'>) => PhotoDoc;
  setEdit: (id: string, edit: PhotoEdit) => void;
  setCover: (id: string, cover: Blob) => Promise<void>;
  duplicate: (id: string) => void;
  remove: (ids: string[]) => Promise<void>;
  copy: (edit: PhotoEdit) => void;
  saveFilter: (name: string, edit: PhotoEdit) => void;
  removeFilter: (id: string) => void;
}

const KEY = 'autocut.photos.v1';

export const usePhotos = create<State>((set, get) => {
  const commit = (patch: Partial<Saved>) => {
    set(patch);
    writeJsonSoon(KEY, () => ({ photos: get().photos, filters: get().filters }));
  };
  return {
    ready: false,
    photos: {},
    filters: [],
    copied: null,

    /** Devuelve si se ha podido leer. Si no, nadie debe borrar archivos dándolos por abandonados. */
    load: async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        const saved = raw ? (JSON.parse(raw) as Partial<Saved>) : {};
        const photos = Object.fromEntries(Object.entries(saved.photos ?? {}).map(([id, p]) => [id, { ...p, edit: upgradeEdit(p.edit) }]));
        set({ photos, filters: (saved.filters ?? []).map((f) => ({ ...f, edit: upgradeEdit(f.edit) })), ready: true });
        return true;
      } catch {
        set({ ready: true });
        return false;
      }
    },

    add: (photo) => {
      const now = Date.now();
      const doc: PhotoDoc = { ...photo, id: createId('f'), createdAt: now, updatedAt: now, edit: NO_EDIT };
      commit({ photos: { ...get().photos, [doc.id]: doc } });
      return doc;
    },

    setEdit: (id, edit) => {
      const doc = get().photos[id];
      if (doc && doc.edit !== edit) commit({ photos: { ...get().photos, [id]: { ...doc, edit, updatedAt: Date.now() } } });
    },

    setCover: async (id, cover) => {
      const { ref } = await importFile({ uri: '', name: 'miniatura.jpg', file: cover });
      // La portada puede estar tapada por el estudio: así, al volver, la encuentra lista.
      await loadThumbnail({ ref, kind: 'photo' }, 0);
      const doc = get().photos[id];
      if (!doc) return deleteFile(ref);
      commit({ photos: { ...get().photos, [id]: { ...doc, cover: ref } } });
      if (doc.cover && !photoRefs().includes(doc.cover)) await deleteFile(doc.cover);
    },

    duplicate: (id) => {
      const doc = get().photos[id];
      if (!doc) return;
      const now = Date.now();
      const copy = { ...doc, id: createId('f'), createdAt: now, updatedAt: now };
      commit({ photos: { ...get().photos, [copy.id]: copy } });
    },

    remove: async (ids) => {
      const gone = ids.flatMap((id) => (get().photos[id] ? docRefs(get().photos[id]) : []));
      commit({ photos: Object.fromEntries(Object.entries(get().photos).filter(([id]) => !ids.includes(id))) });
      // Las copias y los filtros comparten archivos.
      const used = new Set(photoRefs());
      await Promise.all([...new Set(gone)].filter((ref) => !used.has(ref)).map(deleteFile));
    },

    copy: (edit) => set({ copied: portable(edit) }),
    saveFilter: (name, edit) => commit({ filters: [{ id: createId('g'), name, edit: portable(edit) }, ...get().filters] }),
    removeFilter: (id) => commit({ filters: get().filters.filter((f) => f.id !== id) }),
  };
});

const docRefs = (p: PhotoDoc): string[] => [p.ref, ...(p.cover ? [p.cover] : []), ...editRefs(p.edit)];

/** Todos los archivos que usa el estudio de fotos. */
export function photoRefs(): string[] {
  const { photos, filters, copied } = usePhotos.getState();
  return [...Object.values(photos).flatMap(docRefs), ...filters.flatMap((f) => editRefs(f.edit)), ...(copied ? editRefs(copied) : [])];
}

export function useRecentPhotos(): PhotoDoc[] {
  const photos = usePhotos((s) => s.photos);
  return useMemo(() => Object.values(photos).sort((a, b) => b.updatedAt - a.updatedAt), [photos]);
}
