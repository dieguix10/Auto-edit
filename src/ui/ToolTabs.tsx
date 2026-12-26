import { ScrollView, StyleSheet, View } from 'react-native';

import { tick } from './haptics';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, space } from './theme';

export interface ToolTab<T> {
  id: T;
  label: string;
  icon: IconName;
}

/** Barra de herramientas de un editor. `marked` señala las que ya tienen algo cambiado. */
export function ToolTabs<T extends string>({ tabs, value, onChange, marked }: { tabs: ToolTab<T>[]; value: T; onChange: (id: T) => void; marked?: (id: T) => boolean }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bar} contentContainerStyle={styles.row} accessibilityRole="tablist">
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <Tap
            key={t.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              tick();
              onChange(t.id);
            }}
            style={styles.tab}
          >
            <Icon name={t.icon} size={20} tint={active ? color.text : color.faint} />
            <Text variant="small" tone={active ? 'text' : 'faint'} style={styles.label} numberOfLines={1}>
              {t.label}
            </Text>
            {marked?.(t.id) ? <View style={styles.mark} /> : null}
          </Tap>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  row: { flexGrow: 1, paddingTop: space.s, paddingHorizontal: space.xs },
  // El ancho deja la última pestaña visible a medias: se ve que hay más.
  tab: { flexGrow: 1, minWidth: 66, alignItems: 'center', gap: 4, paddingVertical: space.xs },
  label: { fontSize: 11, lineHeight: 14 },
  mark: { position: 'absolute', top: 2, right: 18, width: 5, height: 5, borderRadius: 3, backgroundColor: color.beam },
});
