import { StyleSheet, View } from 'react-native';

import { clock, plural, shortDate } from '@/core/format';
import { totalDuration } from '@/core/timeline';
import type { Project } from '@/core/types';
import { MediaThumb } from '@/ui/MediaThumb';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { radius, space } from '@/ui/theme';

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

export function ProjectCard({ project, onPress }: { project: Project; onPress: () => void }) {
  const cover = projectCover(project);
  return (
    <Tap onPress={onPress} style={styles.card}>
      <MediaThumb media={cover.media} time={cover.time} style={styles.cover} />
      <View>
        <Text variant="label" numberOfLines={1}>
          {project.name}
        </Text>
        <Text variant="small" tone="faint" numberOfLines={1}>
          {projectSummary(project)} · {shortDate(project.updatedAt)}
        </Text>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: { width: 200, gap: space.s },
  cover: { width: 200, height: 124, borderRadius: radius.m },
});
