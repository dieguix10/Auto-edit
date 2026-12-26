import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bytes, clock } from '@/core/format';
import { STYLE_ORDER } from '@/core/styles';
import { STARTS, TEMPLATES } from '@/core/templates';
import type { Project } from '@/core/types';
import { useRecentPhotos } from '@/data/photos';
import { useRecentExports, useRecentProjects } from '@/data/projects';
import { photoStudio } from '@/engine/photo';
import { PhotoStart } from '@/features/home/PhotoStart';
import { StartHero, StartTile } from '@/features/home/StartTile';
import { StylePoster } from '@/features/home/StylePoster';
import { openProject, projectCover, ProjectCard } from '@/features/media/ProjectCard';
import { TemplateCard } from '@/features/media/TemplateCard';
import { PhotoTile } from '@/features/photo/PhotoTile';
import { Mark } from '@/ui/Mark';
import { MediaThumb } from '@/ui/MediaThumb';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, MAX_WIDTH, radius, space, TAB_BAR } from '@/ui/theme';

const [AUTO, ...OTHERS] = STARTS;

/** Una de cada categoría, para que la portada enseñe variedad y no las primeras de la lista. */
const FEATURED = ['party', 'noir', 'camcorder', 'wedding', 'one-color', 'reel', 'ad', 'memories', 'highlights', 'hook'].flatMap((id) => TEMPLATES.find((t) => t.id === id) ?? []);

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, MAX_WIDTH);
  const poster = Math.round(width * 0.56);
  const projects = useRecentProjects();
  const exports = useRecentExports();
  const photos = useRecentPhotos();
  const latest = projects[0];

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { paddingTop: insets.top }]} showsVerticalScrollIndicator={false}>
      <View style={styles.bar}>
        <View style={styles.brand} accessibilityLabel="AutoCut AI">
          <Mark size={22} />
          <Text variant="heading">AutoCut</Text>
        </View>
        {latest ? <Resume project={latest} /> : null}
      </View>

      <View style={{ gap: space.gutter }}>
        <Text variant="display" style={styles.question}>
          ¿Qué quieres crear?
        </Text>
        <View style={styles.starts}>
          <StartHero start={AUTO} onPress={() => router.push(`/project/new?start=${AUTO.id}`)} />
          <View style={styles.others}>
            {OTHERS.map((s) => (
              <StartTile key={s.id} start={s} onPress={() => router.push(`/project/new?start=${s.id}`)} />
            ))}
          </View>
          {photoStudio.available ? <PhotoStart /> : null}
        </View>
      </View>

      <Shelf title="Empieza por un estilo" snap={poster + space.m}>
        {STYLE_ORDER.map((id) => (
          <View key={id} style={snapPoint}>
            <StylePoster id={id} width={poster} onPress={() => router.push(`/project/new?style=${id}`)} />
          </View>
        ))}
      </Shelf>

      {projects.length > 0 ? (
        <Shelf title="Sigue donde lo dejaste" aside={projects.length > 2 ? <More label="Ver todos los proyectos" text="Ver todos" onPress={() => router.push('/projects')} /> : null}>
          {projects.slice(0, 12).map((p) => (
            <ProjectCard key={p.id} project={p} onPress={() => openProject(p)} />
          ))}
        </Shelf>
      ) : null}

      {photos.length > 0 && photoStudio.available ? (
        <Shelf title="Tus fotos" aside={<More label="Ver todas las fotos" text="Ver todas" onPress={() => router.push('/photos')} />}>
          {photos.slice(0, 12).map((p) => (
            <PhotoTile key={p.id} doc={p} width={104} height={132} onPress={() => router.push(`/photo/${p.id}`)} />
          ))}
        </Shelf>
      ) : null}

      <Shelf title="Plantillas" aside={<More label="Ver todas las plantillas" text="Ver todas" onPress={() => router.navigate('/templates')} />}>
        {FEATURED.map((t) => (
          <TemplateCard key={t.id} template={t} width={148} onPress={() => router.push(`/project/new?template=${t.id}`)} />
        ))}
      </Shelf>

      {exports.length > 0 ? (
        <Shelf title="Vídeos terminados">
          {exports.slice(0, 12).map(({ project, record }) => (
            <Tap
              key={record.id}
              accessibilityLabel={`${project.name}, exportado, ${clock(record.duration)}`}
              onPress={() => router.push(`/exported/${project.id}/${record.id}`)}
              style={{ gap: space.s }}
            >
              <MediaThumb media={{ ref: record.ref, kind: 'video' }} time={record.duration / 3} style={[styles.export, { width: (150 * record.width) / record.height }]} />
              <Text variant="small" tone="faint">
                {clock(record.duration)} · {bytes(record.size)}
              </Text>
            </Tap>
          ))}
        </Shelf>
      ) : null}

      <Text variant="small" tone="faint" style={styles.note}>
        Todo se procesa en tu dispositivo. Tus vídeos y tus fotos no se suben a ningún sitio.
      </Text>
    </ScrollView>
  );
}

/** Acceso directo al último proyecto, sin quitarle el sitio a lo que se puede crear. */
function Resume({ project }: { project: Project }) {
  const cover = projectCover(project);
  return (
    <Tap onPress={() => openProject(project)} accessibilityLabel={`Seguir con ${project.name}`} style={styles.resume}>
      <MediaThumb media={cover.media} time={cover.time} style={styles.resumeThumb} />
      <Text variant="label">Seguir</Text>
    </Tap>
  );
}

function More({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  return (
    <Tap onPress={onPress} hitSlop={12} accessibilityLabel={label}>
      <Text variant="label" tone="beam">
        {text}
      </Text>
    </Tap>
  );
}

function Shelf({ title, aside, snap, children }: { title: string; aside?: ReactNode; snap?: number; children: ReactNode }) {
  return (
    <View style={{ gap: space.m }}>
      <View style={styles.shelfHead}>
        <Text variant="heading" role="heading">
          {title}
        </Text>
        {aside}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={snap} style={snap ? snapping : { flexGrow: 0 }} contentContainerStyle={styles.shelf}>
        {children}
      </ScrollView>
    </View>
  );
}

/** En la web, el imán del carrusel lo pone el navegador. */
const snapping = { flexGrow: 0, scrollSnapType: 'x mandatory', scrollPaddingLeft: space.gutter } as unknown as ViewStyle;
const snapPoint = { scrollSnapAlign: 'start' } as unknown as ViewStyle;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingBottom: TAB_BAR + space.xxl, gap: 36 },
  bar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, marginBottom: -24 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  resume: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingLeft: 4, paddingRight: 14, borderRadius: radius.full, backgroundColor: color.raised },
  resumeThumb: { width: 28, height: 28, borderRadius: 14 },
  question: { paddingHorizontal: space.gutter, fontSize: 34, lineHeight: 39 },
  starts: { gap: space.s, paddingHorizontal: space.gutter },
  others: { flexDirection: 'row', gap: space.s },
  shelfHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: space.gutter },
  shelf: { gap: space.m, paddingHorizontal: space.gutter },
  export: { height: 150, borderRadius: radius.m },
  note: { paddingHorizontal: space.gutter, textAlign: 'center' },
});
