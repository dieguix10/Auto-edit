import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { space } from '@/ui/theme';

export function Shelf({ title, aside, flat, children }: { title: string; aside?: ReactNode; /** Lo de dentro ya se coloca solo. */ flat?: boolean; children: ReactNode }) {
  return (
    <View style={{ gap: space.m }}>
      <View style={styles.head}>
        <Text variant="title">{title}</Text>
        {aside}
      </View>
      {flat ? (
        children
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" style={{ flexGrow: 0 }} contentContainerStyle={styles.row}>
          {children}
        </ScrollView>
      )}
    </View>
  );
}

export function More({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  return (
    <Tap onPress={onPress} hitSlop={12} accessibilityLabel={label}>
      <Text variant="label" tone="beam">
        {text}
      </Text>
    </Tap>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: space.gutter },
  row: { gap: space.m, paddingHorizontal: space.gutter },
});
