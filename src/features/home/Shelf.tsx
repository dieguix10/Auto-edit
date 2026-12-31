import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { space } from '@/ui/theme';
import { useWide } from '@/ui/wide';

/** Estantería: se desliza en el móvil y se reparte por la página en un ordenador. */
export function Shelf({ title, aside, flat, children }: { title: string; aside?: ReactNode; /** Lo de dentro ya se coloca solo. */ flat?: boolean; children: ReactNode }) {
  const wide = useWide();
  return (
    <View style={{ gap: wide ? space.l : space.m }}>
      <View style={styles.head}>
        <Text variant="title">{title}</Text>
        {aside}
      </View>
      {flat ? (
        children
      ) : wide ? (
        <View style={[styles.row, styles.spread]}>{children}</View>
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
  spread: { flexDirection: 'row', flexWrap: 'wrap', gap: space.l },
});
