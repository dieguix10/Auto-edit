import { useMemo } from 'react';
import { create } from 'zustand';

import { createId } from '@/core/id';
import { upgradeSettings } from '@/core/styles';
import type { EditSettings, ExportRecord, MediaItem, Project } from '@/core/types';

import { deleteFile, listRefs } from './mediaStore';
import { readJson, writeJsonSoon } from './storage';

const KEY = 'autocut.projects.v1';

interface State {
  ready: boolean;
  projects: Record<string, Project>;
  load: () => Promise<void>;
  create: (name: string, settings: EditSettings, media: MediaItem[]) => Project;
  update: (id: string, patch: Partial<Omit<Project, 'id'>>) => void;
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
      void removeOrphans(projects);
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
      await Promise.all(projectRefs(project).map(deleteFile));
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
  return [...media.map((m) => m.ref), ...exports.map((e) => e.ref), settings.music?.ref, settings.color.lut?.ref, ...settings.overlays.map((o) => o.ref)].filter((ref) => ref != null);
}

/** Archivos importados en un proyecto que nunca se llegó a crear, o que dejaron de usarse. */
async function removeOrphans(projects: Record<string, Project>): Promise<void> {
  const used = new Set(Object.values(projects).flatMap(projectRefs));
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
  return [...project.media, ...project.exports].reduce((sum, i) => sum + i.size, 0);
}
