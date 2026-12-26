import { StyleSheet, View } from 'react-native';

import { HUES } from '@/core/photo/edit';
import type { HueId } from '@/core/photo/types';
import { Button } from '@/ui/Button';
import { tick } from '@/ui/haptics';
import { signed, Slider } from '@/ui/Slider';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, space } from '@/ui/theme';

import type { EditActions } from '../usePhotoEdit';

const PARTS = ['Tono', 'Saturación', 'Luz'];

/** Cambia una sola familia de color: el azul del cielo sin tocar la piel. */
export function MixerPanel({ actions: { edit, begin, drag }, value, onChange, picking, onPick }: { actions: EditActions; value: HueId; onChange: (id: HueId) => void; picking: boolean; onPick: () => void }) {
  const hue = HUES.find((h) => h.id === value)!;
  return (
    <>
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Color">
        {HUES.map((h) => {
          const active = h.id === value;
          return (
            <Tap
              key={h.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={h.name}
              hitSlop={6}
              onPress={() => {
                tick();
                onChange(h.id);
              }}
              style={[styles.ring, active && { borderColor: color.text }]}
            >
              <View style={[styles.dot, { backgroundColor: h.color }]} />
              {edit.mixer[h.id].some((v) => v !== 0) ? <View style={styles.touched} /> : null}
            </Tap>
          );
        })}
      </View>
      <View style={styles.pick}>
        <Text variant="small" tone={picking ? 'dim' : 'text'} style={{ flex: 1 }}>
          {picking ? 'Toca en la foto el color que quieras cambiar.' : hue.name}
        </Text>
        <Button label={picking ? 'Cancelar' : 'Elegir en la foto'} icon={picking ? undefined : 'pick'} kind="secondary" style={styles.small} onPress={onPick} />
      </View>
      {PARTS.map((label, i) => (
        <Slider
          key={label}
          label={label}
          value={edit.mixer[value][i]}
          min={-1}
          max={1}
          origin={0}
          format={signed}
          onBegin={begin}
          onChange={(v) => drag((e) => ({ ...e, mixer: { ...e.mixer, [value]: e.mixer[value].map((x, j) => (j === i ? v : x)) as [number, number, number] } }))}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  ring: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: 'transparent', padding: 3 },
  dot: { flex: 1, borderRadius: 14 },
  touched: { position: 'absolute', bottom: -7, alignSelf: 'center', width: 4, height: 4, borderRadius: 2, backgroundColor: color.text },
  pick: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  small: { height: 38, paddingHorizontal: 14 },
});
