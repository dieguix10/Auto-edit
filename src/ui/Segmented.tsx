import { StyleSheet, View } from 'react-native';

import { tick } from './haptics';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, radius } from './theme';

interface Option<T> {
  value: T;
  label: string;
  disabled?: boolean;
}

/** Una opción entre pocas. */
export function Segmented<T extends string | number | null>({
  options,
  value,
  onChange,
  label,
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Tap
            key={String(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled: !!option.disabled }}
            disabled={option.disabled}
            onPress={() => {
              if (active) return;
              tick();
              onChange(option.value);
            }}
            style={[styles.item, active && styles.active]}
          >
            <Text variant="label" tone={active ? 'text' : option.disabled ? 'faint' : 'dim'} numberOfLines={1}>
              {option.label}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', backgroundColor: color.surface, borderRadius: radius.m, padding: 3 },
  item: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radius.m - 3 },
  active: { backgroundColor: color.pressed },
});
