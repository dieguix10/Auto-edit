import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { color } from './theme';

const PASS = { from: { transform: [{ translateX: '-100%' }] }, to: { transform: [{ translateX: '340%' }] } };

export function Progress({ value, label, over, idle }: { value: number; label: string; /** Encima de una imagen. */ over?: boolean; /** Todavía no ha empezado, o ya ha terminado. */ idle?: boolean }) {
  const still = useReducedMotion();
  const width = useSharedValue(value);
  useEffect(() => {
    width.value = withTiming(value, { duration: 200 });
  }, [value, width]);
  const fill = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, width.value)) * 100}%` }));
  return (
    <View
      style={[styles.track, over && { backgroundColor: 'rgba(255,255,255,0.35)' }]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
    >
      <Animated.View style={[styles.fill, over && { backgroundColor: '#FFFFFF' }, fill]}>{still || idle ? null : <Animated.View style={[styles.glint, over && { backgroundColor: color.beam }, { animationName: PASS, animationDuration: '1.6s', animationTimingFunction: 'ease-in-out', animationIterationCount: 'infinite' }]} />}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 3, borderRadius: 2, backgroundColor: color.raised, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2, backgroundColor: color.beam, overflow: 'hidden' },
  // Sigue pasando aunque el número tarde en cambiar: así se ve que no se ha parado.
  glint: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '30%', backgroundColor: '#FFFFFF', opacity: 0.8 },
});
