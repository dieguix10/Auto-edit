import { router } from 'expo-router';

import { bytes, clock } from '@/core/format';
import { STARTS, TEMPLATES, type StartId } from '@/core/templates';
import { useRecentExports, useRecentProjects } from '@/data/projects';
import { chooseAhead } from '@/features/media/handoff';
import { openProject, ProjectCard } from '@/features/media/ProjectCard';
import { TemplateCard } from '@/features/media/TemplateCard';
import type { IconName } from '@/ui/Icon';
import { MediaThumb } from '@/ui/MediaThumb';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { radius, space } from '@/ui/theme';

import { Montage } from './Montage';
import { Options } from './Options';
import { VIDEO_PAGES } from './pages';
import { Poster } from './Pictures';
import { More, Shelf } from './Shelf';
import { Stage } from './Stage';

const ICONS: Record<StartId, IconName> = { auto: 'look', talk: 'voice', photos: 'photos', manual: 'hand' };

/** Una de cada categoría, para que la portada enseñe variedad y no las primeras de la lista. */
const FEATURED = ['reel', 'wedding', 'noir', 'memories', 'camcorder', 'highlights', 'one-color', 'ad', 'hook', 'party'].flatMap((id) => TEMPLATES.find((t) => t.id === id) ?? []);

const begin = (query: string, photosOnly = false) => {
  chooseAhead(photosOnly ? 'photos' : 'all');
  router.push(`/project/new?${query}` as '/project/new');
};

export function VideoHome() {
  const projects = useRecentProjects();
  const exports = useRecentExports();
  return (
    <>
      <Stage
        pages={VIDEO_PAGES}
        action="Elegir vídeos"
        picture={(page, size) => (page.id === 'auto' ? <Montage {...size} /> : <Poster id={page.id} {...size} />)}
        onGo={(page) => begin(page.id === 'auto' ? 'start=auto' : `style=${page.id}`)}
      />

      {projects.length > 0 ? (
        <Shelf title="Sigue donde lo dejaste" aside={projects.length > 2 ? <More label="Ver todos los proyectos" text="Ver todos" onPress={() => router.push('/projects')} /> : null}>
          {projects.slice(0, 12).map((p) => (
            <ProjectCard key={p.id} project={p} onPress={() => openProject(p)} />
          ))}
        </Shelf>
      ) : null}

      <Shelf title="Otras formas de empezar" flat>
        <Options items={STARTS.slice(1).map((s) => ({ id: s.id, title: s.name, detail: s.summary, icon: ICONS[s.id], onPress: () => begin(`start=${s.id}`, s.id === 'photos') }))} />
      </Shelf>

      <Shelf title="Plantillas" aside={<More label="Ver todas las plantillas" text="Ver todas" onPress={() => router.navigate('/templates')} />}>
        {FEATURED.map((t) => (
          <TemplateCard key={t.id} template={t} width={148} plain onPress={() => router.push(`/project/new?template=${t.id}`)} />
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
