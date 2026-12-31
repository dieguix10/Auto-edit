import { useRef, type ReactNode } from 'react';

import { bytes, clock } from '@/core/format';
import { FEATURED, STARTS, type StartId } from '@/core/templates';
import { useRecentExports, useRecentProjects } from '@/data/projects';
import { bring, chooseAhead } from '@/features/media/handoff';
import { openProject, ProjectCard } from '@/features/media/ProjectCard';
import { TemplateCard } from '@/features/media/TemplateCard';
import { useDrop } from '@/ui/drop';
import type { IconName } from '@/ui/Icon';
import { MediaThumb } from '@/ui/MediaThumb';
import { lift, router } from '@/ui/nav';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { radius, space } from '@/ui/theme';
import { columnsIn, useRoom, useWide } from '@/ui/wide';

import { Montage } from './Montage';
import { Options } from './Options';
import { WIDE } from './layout';
import { VIDEO_PAGES, type VideoPage } from './pages';
import { Poster } from './Pictures';
import { More, Shelf } from './Shelf';
import { Stage } from './Stage';
import { WideStage } from './WideStage';

const ICONS: Record<StartId, IconName> = { auto: 'look', talk: 'voice', photos: 'photos', manual: 'hand' };

const queryOf = (page: VideoPage) => (page.id === 'auto' ? 'start=auto' : `style=${page.id}`);

const begin = (query: string, photosOnly = false) => {
  chooseAhead(photosOnly ? 'photos' : 'all');
  router.push(`/project/new?${query}` as '/project/new');
};

/** `top` va sobre los nombres, solo en un ordenador. */
export function VideoHome({ top }: { top?: ReactNode }) {
  const projects = useRecentProjects();
  const exports = useRecentExports();
  const wide = useWide();
  const room = useRoom(WIDE, true);
  // Una sola fila de cada cosa: lo demás está a un clic en la barra lateral.
  const card = wide ? columnsIn(room, 210, space.l) : { count: 12, cell: 200 };
  const cover = wide ? columnsIn(room, 140, space.l) : { count: FEATURED.length, cell: 148 };
  const page = useRef<VideoPage>(VIDEO_PAGES[0]);
  useDrop((files) => {
    bring(files);
    router.push(`/project/new?${queryOf(page.current)}` as '/project/new');
  });
  const stage = {
    pages: VIDEO_PAGES,
    action: 'Elegir vídeos',
    picture: (p: VideoPage, size: { width: number; height: number; active: boolean }) => (p.id === 'auto' ? <Montage {...size} /> : <Poster id={p.id} {...size} />),
    onGo: (p: VideoPage, photo: unknown) => {
      if (p.id !== 'auto') lift(photo);
      begin(queryOf(p));
    },
  };
  return (
    <>
      {wide ? (
        <WideStage
          {...stage}
          top={top}
          drop="o arrástralos hasta aquí"
          onPage={(p) => {
            page.current = p;
          }}
        />
      ) : (
        <Stage {...stage} />
      )}

      {projects.length > 0 ? (
        <Shelf title="Sigue donde lo dejaste" aside={projects.length > 2 ? <More label="Ver todos los proyectos" text="Ver todos" onPress={() => router.push('/projects')} /> : null}>
          {projects.slice(0, card.count).map((p) => (
            <ProjectCard key={p.id} project={p} width={card.cell} onPress={() => openProject(p)} />
          ))}
        </Shelf>
      ) : null}

      <Shelf title="Otras formas de empezar" flat>
        <Options items={STARTS.slice(1).map((s) => ({ id: s.id, title: s.name, detail: s.summary, icon: ICONS[s.id], onPress: () => begin(`start=${s.id}`, s.id === 'photos') }))} />
      </Shelf>

      <Shelf title="Plantillas" aside={<More label="Ver todas las plantillas" text="Ver todas" onPress={() => router.navigate('/templates')} />}>
        {FEATURED.slice(0, cover.count).map((t) => (
          <TemplateCard key={t.id} template={t} width={cover.cell} plain onPress={() => router.push(`/project/new?template=${t.id}`)} />
        ))}
      </Shelf>

      {exports.length > 0 ? (
        <Shelf title="Vídeos terminados">
          {exports.slice(0, 12).map(({ project, record }) => (
            <Tap key={record.id} accessibilityLabel={`${project.name}, exportado, ${clock(record.duration)}`} onPress={() => router.push(`/exported/${project.id}/${record.id}`)} style={{ gap: space.s }}>
              <MediaThumb media={{ ref: record.ref, kind: 'video' }} time={record.duration / 3} style={{ height: 150, width: (150 * record.width) / record.height, borderRadius: radius.m }} />
              <Text variant="small" tone="faint">
                {clock(record.duration)} · {bytes(record.size)}
              </Text>
            </Tap>
          ))}
        </Shelf>
      ) : null}
    </>
  );
}
