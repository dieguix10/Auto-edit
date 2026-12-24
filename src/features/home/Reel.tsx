import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import type { StyleId } from '@/core/types';
import { art } from '@/data/art';
import { color } from '@/ui/theme';

/** Un montaje de muestra: planos de distinta duración, como los cortaría la app. */
const CLIPS: [style: StyleId, width: number][] = [
  ['travel', 118], ['food', 54], ['social', 78], ['memories', 46], ['cinematic', 142], ['event', 50], ['sport', 66], ['vlog', 92], ['product', 58], ['podcast', 84],
];
const GAP = 3;
const LENGTH = CLIPS.reduce((sum, [, w]) => sum + w + GAP, 0);
const SPEED = 26;

/** La firma de la portada: una línea de tiempo que pasa bajo un cabezal fijo, igual que en el editor. */
export function Reel({ height }: { height: number }) {
  const still = useReducedMotion();
  const x = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    x.value = 0;
    x.value = withRepeat(withTiming(-LENGTH, { duration: (LENGTH / SPEED) * 1000, easing: Easing.linear }), -1);
    return () => cancelAnimation(x);
  }, [still, x]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={{ height, overflow: 'hidden' }} accessibilityElementsHidden pointerEvents="none">
      <Animated.View style={[styles.film, { height }, moving]}>
        {[0, 1].map((turn) =>
          CLIPS.map(([style, width]) => <Image key={`${style}${turn}`} source={art(style)} style={{ width, height, marginRight: GAP, borderRadius: 7, backgroundColor: color.raised }} contentFit="cover" />),
        )}
      </Animated.View>
      <View style={styles.head} />
    </View>
  );
}

const styles = StyleSheet.create({
  film: { flexDirection: 'row', width: LENGTH * 2 },
  head: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, marginLeft: -1, borderRadius: 1, backgroundColor: color.text },
});
