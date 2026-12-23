import { StyleSheet, View } from 'react-native';

import { tick } from '@/ui/haptics';
import { Icon, type IconName } from '@/ui/Icon';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, space } from '@/ui/theme';

export type EditorTab = 'cut' | 'clip' | 'music' | 'color' | 'title' | 'transitions';

const TABS: { id: EditorTab; label: string; icon: IconName; studio?: boolean }[] = [
  { id: 'cut', label: 'Cortar', icon: 'split' },
  { id: 'clip', label: 'Clip', icon: 'clip', studio: true },
  { id: 'music', label: 'Música', icon: 'music', studio: true },
  { id: 'color', label: 'Color', icon: 'color', studio: true },
  { id: 'title', label: 'Título', icon: 'captions', studio: true },
  { id: 'transitions', label: 'Transición', icon: 'cuts' },
];

export function EditorTabs({ value, onChange, studio }: { value: EditorTab; onChange: (tab: EditorTab) => void; studio: boolean }) {
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {TABS.filter((t) => studio || !t.studio).map((t) => {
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
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line, paddingTop: space.s, paddingHorizontal: space.xs },
  tab: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: space.xs },
  label: { fontSize: 11, lineHeight: 14 },
});
