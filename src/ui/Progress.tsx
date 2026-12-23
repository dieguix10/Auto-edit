import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { color } from './theme';

export function Progress({ value, label }: { value: number; label: string }) {
  const width = useSharedValue(value);
  useEffect(() => {
    width.value = withTiming(value, { duration: 200 });
  }, [value, width]);
  const fill = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, width.value)) * 100}%` }));
  return (
    <View
      style={styles.track}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
    >
      <Animated.View style={[styles.fill, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 3, borderRadius: 2, backgroundColor: color.raised, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2, backgroundColor: color.beam },
});
