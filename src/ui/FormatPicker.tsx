import { StyleSheet, View } from 'react-native';

import { aspectOf, FORMAT_NAMES, FORMATS } from '@/core/output';
import type { OutputFormat } from '@/core/types';

import { tick } from './haptics';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, radius, space } from './theme';

/** Área común de los dibujos, para que un formato no parezca más grande que otro. */
const AREA = 620;

export function FormatPicker({ value, onChange }: { value: OutputFormat; onChange: (v: OutputFormat) => void }) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Formato">
      {FORMATS.map((format) => {
        const active = format === value;
        const width = Math.sqrt(AREA * aspectOf(format));
        return (
          <Tap
            key={format}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={`${FORMAT_NAMES[format]}, ${format}`}
            onPress={() => {
              tick();
              onChange(format);
            }}
            style={[styles.card, active && styles.active]}
          >
            <View style={styles.stage}>
              <View style={[styles.box, { width, height: AREA / width, borderColor: active ? color.beam : color.faint }]} />
            </View>
            <Text variant="label" tone={active ? 'text' : 'dim'}>
              {format}
            </Text>
            <Text variant="small" tone="faint" numberOfLines={1} style={styles.name}>
              {FORMAT_NAMES[format]}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.s },
  card: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.m, backgroundColor: color.surface, borderWidth: 1, borderColor: 'transparent' },
  active: { backgroundColor: color.raised, borderColor: color.line },
  stage: { height: 42, alignItems: 'center', justifyContent: 'center' },
  box: { borderWidth: 1.75, borderRadius: 5 },
  name: { fontSize: 11, lineHeight: 15 },
});
