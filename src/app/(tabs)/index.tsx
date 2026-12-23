import { router } from 'expo-router';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bytes, clock } from '@/core/format';
import { TEMPLATES } from '@/core/styles';
import type { Project } from '@/core/types';
import { useRecentExports, useRecentProjects } from '@/data/projects';
import { projectCover, ProjectCard, projectSummary } from '@/features/media/ProjectCard';
import { TemplateCard } from '@/features/media/TemplateCard';
import { Button, IconButton } from '@/ui/Button';
import { Mark } from '@/ui/Mark';
import { MediaThumb } from '@/ui/MediaThumb';
import { Section } from '@/ui/Section';
import { Tap } from '@/ui/Tap';
import { TeaserCar } from '@/ui/TeaserCar';
import { Text } from '@/ui/Text';
import { color, MAX_WIDTH, radius, space } from '@/ui/theme';

const newProject = () => router.push('/project/new');
const openProject = (p: Project) => router.push(p.timeline?.length ? `/project/${p.id}/editor` : `/project/${p.id}/auto`);

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, MAX_WIDTH);
  const projects = useRecentProjects();
  const exports = useRecentExports();
  const [latest, ...older] = projects;

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { paddingTop: insets.top }]} showsVerticalScrollIndicator={false}>
      <View style={styles.bar}>
        <View style={styles.brand} accessibilityLabel="AutoCut AI">
          <Mark size={22} />
          <Text variant="heading">AutoCut</Text>
        </View>
        {latest ? <IconButton icon="plus" label="Nuevo proyecto" onPress={newProject} style={styles.add} /> : null}
      </View>

      {latest ? <Latest project={latest} width={width} /> : <Welcome width={width} />}

      {older.length > 0 ? (
        <Shelf title="Proyectos recientes">
          {older.slice(0, 12).map((p) => (
            <ProjectCard key={p.id} project={p} onPress={() => openProject(p)} />
          ))}
        </Shelf>
      ) : null}

      {exports.length > 0 ? (
        <Shelf title="Vídeos exportados">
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

      <Shelf title="Empezar con una plantilla">
        {TEMPLATES.map((t) => (
          <TemplateCard key={t.id} template={t} width={208} onPress={() => router.push(`/project/new?template=${t.id}`)} />
        ))}
      </Shelf>
    </ScrollView>
  );
}

function Welcome({ width }: { width: number }) {
  return (
    <View>
      <View style={styles.car}>
        <TeaserCar width={width} />
      </View>
      <View style={styles.welcome}>
        <Text variant="display">Tus tomas,{'\n'}ya montadas</Text>
        <Text tone="dim">Elige los vídeos. AutoCut mide cada toma, se queda con los mejores tramos y te entrega un montaje que puedes retocar.</Text>
        <Button label="Nuevo proyecto" onPress={newProject} style={styles.start} />
        <Text variant="small" tone="faint">
          Todo se procesa en tu dispositivo.
        </Text>
      </View>
    </View>
  );
}

function Latest({ project, width }: { project: Project; width: number }) {
  const cover = projectCover(project);
  const inner = width - space.gutter * 2;
  return (
    <View style={styles.latest}>
      <Tap onPress={() => openProject(project)} accessibilityLabel={`Continuar con ${project.name}`} style={{ gap: space.l }}>
        <MediaThumb media={cover.media} time={cover.time} style={{ width: inner, height: inner * 0.94, borderRadius: radius.l }} />
        <View style={styles.latestText}>
          <View style={{ flex: 1 }}>
            <Text variant="title" numberOfLines={1}>
              {project.name}
            </Text>
            <Text tone="dim">{projectSummary(project)}</Text>
          </View>
          <View style={styles.continue}>
            <Text variant="label" tone="onLight">
              {project.timeline?.length ? 'Continuar' : 'Montar'}
            </Text>
          </View>
        </View>
      </Tap>
    </View>
  );
}

function Shelf({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ paddingLeft: space.gutter }}>
      <Section title={title}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
          {children}
        </ScrollView>
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingBottom: space.xxl, gap: 36 },
  bar: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.gutter, paddingRight: space.m, marginBottom: -24 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  add: { backgroundColor: color.raised, width: 36, height: 36 },
  car: { marginTop: space.s },
  welcome: { paddingHorizontal: space.gutter, gap: space.m, marginTop: -4 },
  start: { marginTop: space.m, marginBottom: space.xs },
  latest: { paddingHorizontal: space.gutter },
  latestText: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  continue: { backgroundColor: color.text, borderRadius: radius.full, paddingHorizontal: 18, height: 38, justifyContent: 'center' },
  shelf: { gap: space.m, paddingRight: space.gutter },
  export: { height: 150, borderRadius: radius.m },
});
