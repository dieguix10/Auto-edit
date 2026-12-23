import { ScrollView, StyleSheet } from 'react-native';

import { tick } from './haptics';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, radius, space } from './theme';

/** Una opción entre varias cuando no caben en una sola barra. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: space.s }}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Tap
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => {
              tick();
              onChange(o.value);
            }}
            style={[styles.chip, active && styles.active]}
          >
            <Text variant="label" tone={active ? 'onLight' : 'dim'}>
              {o.label}
            </Text>
          </Tap>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chip: { height: 36, paddingHorizontal: 15, borderRadius: radius.full, backgroundColor: color.raised, justifyContent: 'center' },
  active: { backgroundColor: color.text },
});
