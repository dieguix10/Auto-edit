import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { seconds } from '@/core/format';
import { explain, roleName } from '@/core/story';
import type { Project } from '@/core/types';
import { tick } from '@/ui/haptics';
import { MediaThumb } from '@/ui/MediaThumb';
import { Section } from '@/ui/Section';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, space } from '@/ui/theme';

/** La estructura del montaje, plano a plano, y el motivo de cada uno. */
export function StoryStrip({ project, onOpen }: { project: Project; onOpen?: (index: number) => void }) {
  const clips = project.timeline ?? [];
  const [index, setIndex] = useState(0);
  const chosen = clips[Math.min(index, clips.length - 1)];
  if (!clips.some((c) => c.note)) return null;
  return (
    <Section title="Por qué cada plano">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.row}>
        {clips.map((clip, i) => {
          const role = clip.note?.role;
          const opens = role != null && role !== clips[i - 1]?.note?.role;
          return (
            <View key={clip.id} style={{ gap: 6 }}>
              {/* El nombre de cada parte va sobre su primer plano y puede asomar sobre los siguientes. */}
              <View style={styles.label}>
                {opens ? (
                  <Text variant="small" tone={role === 'peak' ? 'beam' : 'faint'} numberOfLines={1} style={styles.role}>
                    {roleName(role)}
                  </Text>
                ) : null}
              </View>
              <Tap
                onPress={() => {
                  tick();
                  setIndex(i);
                  onOpen?.(i);
                }}
                accessibilityLabel={`Plano ${i + 1}, ${seconds(clip.duration)}. ${clip.note ? explain(clip.note) : ''}`}
                accessibilityState={{ selected: clip === chosen }}
              >
                <MediaThumb media={project.media.find((m) => m.id === clip.mediaId)} time={clip.start + (clip.duration * (clip.speed ?? 1)) / 2} style={[styles.thumb, { borderColor: clip === chosen ? color.beam : 'transparent' }]} />
              </Tap>
            </View>
          );
        })}
      </ScrollView>
      {chosen?.note ? (
        <Text variant="small" tone="dim">
          Plano {clips.indexOf(chosen) + 1} · {seconds(chosen.duration)}. {explain(chosen.note)}
        </Text>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0, marginHorizontal: -space.gutter },
  row: { gap: space.xs, paddingHorizontal: space.gutter },
  label: { height: 18, width: 50 },
  role: { position: 'absolute', width: 130, maxWidth: 130, fontSize: 12 },
  thumb: { width: 50, height: 66, borderRadius: 8, borderWidth: 2 },
});
