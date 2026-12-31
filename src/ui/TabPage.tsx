import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './Text';
import { Inset } from './Strip';
import { color, MAX_WIDTH, space, TAB_BAR } from './theme';
import { EDGE, useWide } from './wide';

/** Página de primer nivel, con título grande. */
export function TabPage({ title, action, most = 720, children }: { title: string; action?: ReactNode; /** Hasta dónde crece en un ordenador. */ most?: number; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const wide = useWide();
  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space.l }, wide && { maxWidth: most, paddingHorizontal: EDGE, paddingTop: space.xl, paddingBottom: space.xxl }]}
      showsVerticalScrollIndicator={wide}
    >
      <View style={styles.head}>
        <Text variant="display">{title}</Text>
        {action}
      </View>
      <Inset value={wide ? EDGE : space.gutter}>{children}</Inset>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space.gutter, paddingBottom: TAB_BAR + space.xxl, gap: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
});
