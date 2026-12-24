import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { clock, plural, shortDate } from '@/core/format';
import { totalDuration } from '@/core/timeline';
import type { Project } from '@/core/types';
import { Icon } from '@/ui/Icon';
import { MediaThumb } from '@/ui/MediaThumb';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { radius, space } from '@/ui/theme';

import { ProjectMenu } from './ProjectMenu';

export const openProject = (p: Project) => router.push(p.timeline?.length ? `/project/${p.id}/editor` : `/project/${p.id}/auto`);

/** Fotograma que representa al proyecto: el primero del montaje, o del material si aún no hay. */
export function projectCover(project: Project) {
  const clip = project.timeline?.[0];
  const media = clip ? project.media.find((m) => m.id === clip.mediaId) : project.media[0];
  return { media: media ?? project.media[0], time: clip ? clip.start + clip.duration / 2 : 0.5 };
}

export function projectSummary(project: Project): string {
  return project.timeline?.length
    ? `${clock(totalDuration(project.timeline))} · ${project.settings.format}`
    : `Sin montar · ${plural(project.media.length, 'archivo', 'archivos')}`;
}

export function ProjectCard({ project, width = 200, onPress }: { project: Project; width?: number; onPress: () => void }) {
  const cover = projectCover(project);
  const [menu, setMenu] = useState(false);
  return (
    <View style={{ width, gap: space.s }}>
      <Tap onPress={onPress} accessibilityLabel={`Abrir ${project.name}`}>
        <MediaThumb media={cover.media} time={cover.time} style={{ width, height: Math.round(width * 0.62), borderRadius: radius.m }} />
      </Tap>
      <View style={styles.foot}>
        <Tap onPress={onPress} style={{ flex: 1 }} importantForAccessibility="no" tabIndex={-1}>
          <Text variant="label" numberOfLines={1}>
            {project.name}
          </Text>
          <Text variant="small" tone="faint" numberOfLines={1}>
            {projectSummary(project)}
            {width > 180 ? ` · ${shortDate(project.updatedAt)}` : ''}
          </Text>
        </Tap>
        <Tap onPress={() => setMenu(true)} hitSlop={8} accessibilityLabel={`Más opciones de ${project.name}`} style={styles.more}>
          <Icon name="more" size={18} />
        </Tap>
      </View>
      {menu ? <ProjectMenu project={project} onClose={() => setMenu(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  more: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
});
