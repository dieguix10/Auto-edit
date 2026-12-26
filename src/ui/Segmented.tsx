import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { settle } from './Appear';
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
  const at = options.findIndex((o) => o.value === value);
  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {at < 0 ? null : (
        <View style={styles.rail} pointerEvents="none">
          <Animated.View
            style={[
              styles.knob,
              { width: `${100 / options.length}%`, transform: [{ translateX: `${at * 100}%` }] },
              { transitionProperty: 'transform', transitionDuration: '300ms', transitionTimingFunction: settle },
            ]}
          />
        </View>
      )}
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
            style={styles.item}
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
  rail: { position: 'absolute', left: 3, right: 3, top: 3, bottom: 3 },
  knob: { height: '100%', borderRadius: radius.m - 3, backgroundColor: color.pressed },
});
