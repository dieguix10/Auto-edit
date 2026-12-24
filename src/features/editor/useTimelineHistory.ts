import { useCallback, useRef, useState } from 'react';

import type { Clip, EditSettings, Project, Speech } from '@/core/types';
import { useProjects } from '@/data/projects';

const LIMIT = 50;

interface Snapshot extends Pick<Project, 'timeline' | 'settings'> {
  /** Texto de un archivo, solo si el cambio lo toca: lo demás del material no se deshace. */
  speech?: { mediaId: string; value: Speech };
}

/** Cambios del montaje con deshacer y rehacer: cortes, ajustes y texto. El historial dura lo que dure la pantalla. */
export function useTimelineHistory(project: Project) {
  const update = useProjects((s) => s.update);
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const [can, setCan] = useState({ undo: false, redo: false });
  const id = project.id;

  const refresh = useCallback(() => setCan({ undo: past.current.length > 0, redo: future.current.length > 0 }), []);

  const read = useCallback(
    (mediaId?: string): Snapshot => {
      const now = useProjects.getState().projects[id];
      const value = mediaId ? now.media.find((m) => m.id === mediaId)?.speech : null;
      return { timeline: now?.timeline ?? [], settings: now.settings, ...(mediaId && value ? { speech: { mediaId, value } } : null) };
    },
    [id],
  );

  /** Guarda el estado actual como punto de retorno; se llama una vez al empezar un gesto. */
  const checkpoint = useCallback(
    (mediaId?: string) => {
      past.current = [...past.current.slice(-LIMIT + 1), read(typeof mediaId === 'string' ? mediaId : undefined)];
      future.current = [];
      refresh();
    },
    [read, refresh],
  );

  const restore = useCallback(
    ({ timeline, settings, speech }: Snapshot) => {
      const { media } = useProjects.getState().projects[id];
      update(id, { timeline, settings, ...(speech ? { media: media.map((m) => (m.id === speech.mediaId ? { ...m, speech: speech.value } : m)) } : null) });
    },
    [id, update],
  );

  /** Aplica un cambio sin crear punto de retorno. */
  const preview = useCallback((change: (clips: Clip[]) => Clip[]) => update(id, { timeline: change(read().timeline ?? []) }), [id, read, update]);

  const apply = useCallback(
    (change: (clips: Clip[]) => Clip[]) => {
      const before = read().timeline ?? [];
      const after = change(before);
      if (after === before) return;
      checkpoint();
      update(id, { timeline: after });
    },
    [checkpoint, id, read, update],
  );

  const previewSettings = useCallback((patch: Partial<EditSettings>) => update(id, { settings: { ...read().settings, ...patch } }), [id, read, update]);

  const applySettings = useCallback(
    (patch: Partial<EditSettings>) => {
      checkpoint();
      previewSettings(patch);
    },
    [checkpoint, previewSettings],
  );

  /** Corrige lo que se dice en un archivo. */
  const applySpeech = useCallback(
    (mediaId: string, value: Speech) => {
      checkpoint(mediaId);
      restore({ ...read(), speech: { mediaId, value } });
    },
    [checkpoint, read, restore],
  );

  const step = useCallback(
    (from: { current: Snapshot[] }, to: { current: Snapshot[] }) => {
      const target = from.current.pop();
      if (target) {
        to.current.push(read(target.speech?.mediaId));
        restore(target);
      }
      refresh();
    },
    [read, refresh, restore],
  );
  const undo = useCallback(() => step(past, future), [step]);
  const redo = useCallback(() => step(future, past), [step]);

  return { apply, preview, applySettings, previewSettings, applySpeech, checkpoint: checkpoint as () => void, undo, redo, canUndo: can.undo, canRedo: can.redo };
}
