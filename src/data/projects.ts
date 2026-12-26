import { useMemo } from 'react';
import { create } from 'zustand';

import { createId } from '@/core/id';
import { upgradeSettings } from '@/core/styles';
import type { EditSettings, ExportRecord, MediaItem, Project } from '@/core/types';

import { deleteFile, listRefs } from './mediaStore';
import { photoRefs, usePhotos } from './photos';
import { readJson, writeJsonSoon } from './storage';

const KEY = 'autocut.projects.v1';

interface State {
  ready: boolean;
  projects: Record<string, Project>;
  load: () => Promise<void>;
  create: (name: string, settings: EditSettings, media: MediaItem[]) => Project;
  update: (id: string, patch: Partial<Omit<Project, 'id'>>) => void;
  /** Otro proyecto con el mismo montaje. No copia los archivos: los comparten. */
  duplicate: (id: string) => Project | null;
  remove: (id: string) => Promise<void>;
  removeExport: (projectId: string, exportId: string) => Promise<void>;
}

export const useProjects = create<State>((set, get) => {
  const commit = (projects: Record<string, Project>) => {
    set({ projects });
    writeJsonSoon(KEY, () => get().projects);
  };
  return {
    ready: false,
    projects: {},

    load: async () => {
      const saved = (await readJson<Record<string, Project>>(KEY)) ?? {};
      const projects = Object.fromEntries(Object.entries(saved).map(([id, p]) => [id, { ...p, settings: upgradeSettings(p.settings) }]));
      set({ projects, ready: true });
      // Las fotos del estudio están en el mismo almacén: sin saber cuáles son no se puede limpiar.
      if (await usePhotos.getState().load()) void removeOrphans(projects);
    },

    create: (name, settings, media) => {
      const now = Date.now();
      const project: Project = {
        id: createId('p'),
        name,
        createdAt: now,
        updatedAt: now,
        settings,
        media,
        timeline: null,
        exports: [],
      };
      commit({ ...get().projects, [project.id]: project });
      return project;
    },

    update: (id, patch) => {
      const project = get().projects[id];
      if (!project) return;
      commit({ ...get().projects, [id]: { ...project, ...patch, updatedAt: Date.now() } });
    },

    remove: async (id) => {
      const { [id]: project, ...rest } = get().projects;
      if (!project) return;
      commit(rest);
      // Un duplicado comparte los archivos con el original.
      const shared = new Set(Object.values(rest).flatMap(projectRefs));
      await Promise.all(projectRefs(project).filter((ref) => !shared.has(ref)).map(deleteFile));
    },

    duplicate: (id) => {
      const project = get().projects[id];
      if (!project) return null;
      const now = Date.now();
      const copy: Project = { ...project, id: createId('p'), name: `${project.name} (copia)`, createdAt: now, updatedAt: now, exports: [] };
      commit({ ...get().projects, [copy.id]: copy });
      return copy;
    },

    removeExport: async (projectId, exportId) => {
      const project = get().projects[projectId];
      const record = project?.exports.find((e) => e.id === exportId);
      if (!project || !record) return;
      get().update(projectId, { exports: project.exports.filter((e) => e.id !== exportId) });
      await deleteFile(record.ref);
    },
  };
});

/** Todo lo que un proyecto guarda en disco: material, exportaciones, música, LUT e imágenes propias. */
function projectRefs({ media, exports, settings }: Project): string[] {
  return [...media.map((m) => m.ref), ...exports.map((e) => e.ref), settings.music?.ref, settings.color.lut?.ref, settings.color.log?.own?.ref, ...settings.overlays.map((o) => o.ref), ...settings.voice.map((v) => v.ref)].filter((ref) => ref != null);
}

/** Archivos importados en un proyecto que nunca se llegó a crear, o que dejaron de usarse. */
async function removeOrphans(projects: Record<string, Project>): Promise<void> {
  const used = new Set([...Object.values(projects).flatMap(projectRefs), ...photoRefs()]);
  const stored = await listRefs().catch(() => []);
  await Promise.all(stored.filter((ref) => !used.has(ref)).map((ref) => deleteFile(ref).catch(() => {})));
}

export function useProject(id: string | undefined): Project | undefined {
  return useProjects((s) => (id ? s.projects[id] : undefined));
}

export function useRecentProjects(): Project[] {
  const projects = useProjects((s) => s.projects);
  return useMemo(() => Object.values(projects).sort((a, b) => b.updatedAt - a.updatedAt), [projects]);
}

export function useRecentExports(): { project: Project; record: ExportRecord }[] {
  const projects = useProjects((s) => s.projects);
  return useMemo(
    () =>
      Object.values(projects)
        .flatMap((project) => project.exports.map((record) => ({ project, record })))
        .sort((a, b) => b.record.createdAt - a.record.createdAt),
    [projects],
  );
}

export function projectBytes(project: Project): number {
  return [...project.media, ...project.exports, ...project.settings.voice].reduce((sum, i) => sum + i.size, 0);
}
