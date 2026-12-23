import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { tick } from './haptics';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, space } from './theme';

/** Fila con interruptor. */
export function Toggle({ label, detail, value, onChange }: { label: string; detail?: string; value: boolean; onChange: (value: boolean) => void }) {
  const on = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    on.value = withTiming(value ? 1 : 0, { duration: 160 });
  }, [value, on]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.value, [0, 1], [color.pressed, color.beam]) }));
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: on.value * 18 }],
    backgroundColor: interpolateColor(on.value, [0, 1], [color.dim, color.onLight]),
  }));
  return (
    <Tap
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      onPress={() => {
        tick();
        onChange(!value);
      }}
      style={styles.row}
    >
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="label">{label}</Text>
        {detail ? (
          <Text variant="small" tone="faint">
            {detail}
          </Text>
        ) : null}
      </View>
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, knob]} />
      </Animated.View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.l, minHeight: 44 },
  track: { width: 44, height: 26, borderRadius: 13, padding: 3 },
  knob: { width: 20, height: 20, borderRadius: 10 },
});
