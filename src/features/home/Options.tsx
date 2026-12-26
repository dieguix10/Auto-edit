import { StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/ui/Icon';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

export interface Option {
  id: string;
  title: string;
  detail: string;
  icon: IconName;
  onPress: () => void;
}

/** Otras maneras de empezar: qué hace cada una, dicho en una línea. */
export function Options({ items, disabled }: { items: Option[]; disabled?: boolean }) {
  return (
    <View style={styles.list}>
      {items.map((o, i) => (
        <Tap key={o.id} disabled={disabled} onPress={o.onPress} accessibilityLabel={`${o.title}. ${o.detail}`} style={styles.row}>
          <View style={styles.icon}>
            <Icon name={o.icon} size={19} />
          </View>
          <View style={[styles.text, i < items.length - 1 && styles.line]}>
            <View style={{ flex: 1 }}>
              <Text variant="heading">{o.title}</Text>
              <Text variant="small" tone="dim">
                {o.detail}
              </Text>
            </View>
            <Icon name="right" size={17} tint={color.faint} />
          </View>
        </Tap>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginHorizontal: space.gutter, borderRadius: radius.l, backgroundColor: color.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingLeft: space.m },
  icon: { width: 38, height: 38, borderRadius: 11, backgroundColor: color.raised, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 66, paddingRight: space.l, paddingVertical: space.s },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
});
