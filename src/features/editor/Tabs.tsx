import { memo } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { tick } from '@/ui/haptics';
import { Icon, type IconName } from '@/ui/Icon';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, space } from '@/ui/theme';

export type EditorTab = 'cut' | 'clip' | 'effects' | 'layers' | 'title' | 'captions' | 'voice' | 'music' | 'sound' | 'color' | 'transitions';

const TABS: { id: EditorTab; label: string; icon: IconName; studio?: boolean }[] = [
  { id: 'cut', label: 'Cortar', icon: 'split' },
  { id: 'clip', label: 'Clip', icon: 'clip', studio: true },
  { id: 'effects', label: 'Efectos', icon: 'effects', studio: true },
  { id: 'layers', label: 'Capas', icon: 'layers', studio: true },
  { id: 'title', label: 'Título', icon: 'captions', studio: true },
  { id: 'captions', label: 'Subtítulos', icon: 'subtitles', studio: true },
  { id: 'music', label: 'Música', icon: 'music', studio: true },
  { id: 'voice', label: 'Voz', icon: 'mic', studio: true },
  { id: 'sound', label: 'Sonido', icon: 'sound', studio: true },
  { id: 'color', label: 'Color', icon: 'color', studio: true },
  { id: 'transitions', label: 'Transición', icon: 'cuts' },
];

export const EditorTabs = memo(function EditorTabs({ value, onChange, studio }: { value: EditorTab; onChange: (tab: EditorTab) => void; studio: boolean }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bar} contentContainerStyle={styles.row} accessibilityRole="tablist">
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
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  bar: { flexGrow: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  row: { flexGrow: 1, paddingTop: space.s, paddingHorizontal: space.xs },
  // El ancho deja la última pestaña visible a medias: se ve que hay más.
  tab: { flexGrow: 1, minWidth: 66, alignItems: 'center', gap: 4, paddingVertical: space.xs },
  label: { fontSize: 11, lineHeight: 14 },
});
