import { StyleSheet, View, type DimensionValue } from 'react-native';

import { LOOKS } from '@/core/color';
import { clock } from '@/core/format';
import type { Template } from '@/core/styles';
import { engine } from '@/engine/engine';
import { RhythmStrip } from '@/ui/RhythmStrip';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

export function TemplateCard({ template, width, onPress }: { template: Omit<Template, 'summary'> & { summary?: string }; width: DimensionValue; onPress: () => void }) {
  const { style, transitions, targetDuration, format, pace, music, color: look } = template.settings;
  const extras = engine.canCompose ? [music?.name, look.look === 'natural' ? null : LOOKS[look.look].name] : [];
  return (
    <Tap onPress={onPress} style={[styles.card, { width }]}>
      <RhythmStrip style={style} transitions={transitions} pace={pace} height={36} />
      <View style={{ gap: 2 }}>
        <Text variant="label" numberOfLines={1}>
          {template.name}
        </Text>
        {template.summary ? (
          <Text variant="small" tone="dim" numberOfLines={2}>
            {template.summary}
          </Text>
        ) : null}
        <Text variant="small" tone="faint" numberOfLines={1} style={{ marginTop: 4 }}>
          {[targetDuration == null ? 'Todo' : clock(targetDuration), format, ...extras].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.surface, borderRadius: radius.l, padding: space.l, gap: space.l },
});
