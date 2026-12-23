import { useCallback, useRef, useState } from 'react';

import type { Clip, EditSettings, Project } from '@/core/types';
import { useProjects } from '@/data/projects';

const LIMIT = 50;

type Snapshot = Pick<Project, 'timeline' | 'settings'>;

/** Cambios del montaje con deshacer: cortes y ajustes. El historial dura lo que dure la pantalla. */
export function useTimelineHistory(project: Project) {
  const update = useProjects((s) => s.update);
  const past = useRef<Snapshot[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const id = project.id;

  const read = useCallback((): Snapshot => {
    const now = useProjects.getState().projects[id];
    return { timeline: now?.timeline ?? [], settings: now.settings };
  }, [id]);

  /** Guarda el estado actual como punto de retorno; se llama una vez al empezar un gesto. */
  const checkpoint = useCallback(() => {
    past.current = [...past.current.slice(-LIMIT + 1), read()];
    setCanUndo(true);
  }, [read]);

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

  const undo = useCallback(() => {
    const previous = past.current.pop();
    if (previous) update(id, previous);
    setCanUndo(past.current.length > 0);
  }, [id, update]);

  return { apply, preview, applySettings, previewSettings, checkpoint, undo, canUndo };
}
