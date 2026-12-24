import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bytes, clock } from '@/core/format';
import { STYLE_ORDER } from '@/core/styles';
import { STARTS, TEMPLATES } from '@/core/templates';
import type { Project } from '@/core/types';
import { useRecentExports, useRecentProjects } from '@/data/projects';
import { StartTile } from '@/features/home/StartTile';
import { StylePoster } from '@/features/home/StylePoster';
import { projectCover, ProjectCard } from '@/features/media/ProjectCard';
import { TemplateCard } from '@/features/media/TemplateCard';
import { Mark } from '@/ui/Mark';
import { MediaThumb } from '@/ui/MediaThumb';
import { Section } from '@/ui/Section';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, MAX_WIDTH, radius, space } from '@/ui/theme';

const openProject = (p: Project) => router.push(p.timeline?.length ? `/project/${p.id}/editor` : `/project/${p.id}/auto`);

/** Una de cada categoría, para que la portada enseñe variedad y no las primeras de la lista. */
const FEATURED = ['party', 'noir', 'camcorder', 'wedding', 'one-color', 'reel', 'ad', 'memories', 'highlights', 'hook'].flatMap((id) => TEMPLATES.find((t) => t.id === id) ?? []);

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, MAX_WIDTH);
  const poster = Math.round(width * 0.7);
  const projects = useRecentProjects();
  const exports = useRecentExports();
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
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={poster + space.m}
          style={snapping}
          contentContainerStyle={styles.posters}
        >
          {STYLE_ORDER.map((id) => (
            <View key={id} style={snapPoint}>
              <StylePoster id={id} width={poster} onPress={() => router.push(`/project/new?style=${id}`)} />
            </View>
          ))}
        </ScrollView>
        <View style={styles.starts}>
          {STARTS.map((s) => (
            <StartTile key={s.id} start={s} onPress={() => router.push(`/project/new?start=${s.id}`)} />
          ))}
        </View>
      </View>

      {projects.length > 0 ? (
        <Shelf title="Sigue donde lo dejaste">
          {projects.slice(0, 12).map((p) => (
            <ProjectCard key={p.id} project={p} onPress={() => openProject(p)} />
          ))}
        </Shelf>
      ) : null}

      <Shelf title="Plantillas" aside={<More onPress={() => router.navigate('/templates')} />}>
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
        Todo se procesa en tu dispositivo. Tus vídeos no se suben a ningún sitio.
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

function More({ onPress }: { onPress: () => void }) {
  return (
    <Tap onPress={onPress} hitSlop={12} accessibilityLabel="Ver todas las plantillas" style={{ paddingRight: space.gutter }}>
      <Text variant="label" tone="beam">
        Ver todas
      </Text>
    </Tap>
  );
}

function Shelf({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ paddingLeft: space.gutter }}>
      <Section title={title} aside={aside}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
          {children}
        </ScrollView>
      </Section>
    </View>
  );
}

/** En la web, el imán del carrusel lo pone el navegador. */
const snapping = { flexGrow: 0, scrollSnapType: 'x mandatory', scrollPaddingLeft: space.gutter } as unknown as ViewStyle;
const snapPoint = { scrollSnapAlign: 'start' } as unknown as ViewStyle;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingBottom: space.xxl, gap: 36 },
  bar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, marginBottom: -24 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  resume: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingLeft: 4, paddingRight: 14, borderRadius: radius.full, backgroundColor: color.raised },
  resumeThumb: { width: 28, height: 28, borderRadius: 14 },
  question: { paddingHorizontal: space.gutter, fontSize: 34, lineHeight: 39 },
  posters: { gap: space.m, paddingHorizontal: space.gutter },
  starts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingHorizontal: space.gutter },
  shelf: { gap: space.m, paddingRight: space.gutter },
  export: { height: 150, borderRadius: radius.m },
  note: { paddingHorizontal: space.gutter, textAlign: 'center' },
});
