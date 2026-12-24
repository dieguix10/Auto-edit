import { StyleSheet, View } from 'react-native';

import type { Start, StartId } from '@/core/templates';
import { Icon, type IconName } from '@/ui/Icon';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

import { Reel } from './Reel';

const ICONS: Record<StartId, IconName> = { auto: 'look', talk: 'voice', photos: 'photos', manual: 'hand' };

/** Otra forma de empezar. */
export function StartTile({ start, onPress }: { start: Start; onPress: () => void }) {
  return (
    <Tap onPress={onPress} accessibilityLabel={`${start.name}. ${start.summary}`} style={styles.tile}>
      <Icon name={ICONS[start.id]} size={20} />
      <Text variant="label">{start.name}</Text>
    </Tap>
  );
}

/** La manera principal de empezar: poner los vídeos y dejar que la app haga el resto. */
export function StartHero({ start, onPress }: { start: Start; onPress: () => void }) {
  return (
    <Tap onPress={onPress} accessibilityLabel={`${start.name}. ${start.summary}`} style={styles.hero}>
      <Reel height={132} />
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title">{start.name}</Text>
          <Text variant="small" tone="dim">
            {start.summary}
          </Text>
        </View>
        <View style={styles.go}>
          <Icon name="plus" size={22} tint={color.onLight} />
        </View>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, minHeight: 92, justifyContent: 'space-between', gap: space.m, padding: space.m, borderRadius: radius.m, backgroundColor: color.surface },
  hero: { borderRadius: radius.l, overflow: 'hidden', backgroundColor: color.surface, paddingTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.l },
  go: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: color.text },
});
