import { StyleSheet, View } from 'react-native';

import type { Start, StartId } from '@/core/templates';
import { Icon, type IconName } from '@/ui/Icon';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

const ICONS: Record<StartId, IconName> = { auto: 'look', talk: 'voice', photos: 'photos', manual: 'hand' };

export function StartTile({ start, onPress }: { start: Start; onPress: () => void }) {
  return (
    <Tap onPress={onPress} accessibilityLabel={`${start.name}. ${start.summary}`} style={styles.tile}>
      <Icon name={ICONS[start.id]} size={22} tint={start.id === 'auto' ? color.beam : color.text} />
      <View style={{ gap: 1 }}>
        <Text variant="heading">{start.name}</Text>
        <Text variant="small" tone="dim">
          {start.summary}
        </Text>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  tile: { flexGrow: 1, flexBasis: '46%', minHeight: 118, justifyContent: 'space-between', gap: space.m, padding: 14, borderRadius: radius.m, backgroundColor: color.surface },
});
