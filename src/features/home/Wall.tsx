import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import type { StyleId } from '@/core/types';
import { art } from '@/data/art';
import { color } from '@/ui/theme';

type Shot = [style: StyleId, width: number];

/** Cuatro pistas de montaje. Cada una va a su paso, y todas pasan por el mismo cabezal. */
const TRACKS: { speed: number; shots: Shot[] }[] = [
  { speed: 16, shots: [['travel', 168], ['food', 74], ['event', 118], ['vlog', 92], ['cinematic', 150]] },
  { speed: 25, shots: [['sport', 96], ['cinematic', 188], ['product', 70], ['social', 132], ['memories', 84]] },
  { speed: 12, shots: [['podcast', 112], ['event', 86], ['travel', 144], ['food', 128], ['sport', 78]] },
  { speed: 20, shots: [['vlog', 150], ['memories', 98], ['cinematic', 110], ['product', 124], ['event', 80]] },
];
const GAP = 4;

/** La firma de la portada: una mesa de montaje en marcha, con los planos que cortaría la app. */
export function Wall({ height, moving }: { height: number; moving: boolean }) {
  const still = useReducedMotion();
  const row = (height - GAP * (TRACKS.length - 1)) / TRACKS.length;
  return (
    <View style={{ height, gap: GAP, overflow: 'hidden' }}>
      {TRACKS.map(({ speed, shots }, i) => {
        const length = shots.reduce((sum, [, w]) => sum + w + GAP, 0);
        return (
          <Animated.View
            key={i}
            style={[
              { flexDirection: 'row', width: length * 2, height: row },
              // Animación declarada: en la web la mueve la gráfica, sin gastar el hilo de la página.
              !still && {
                animationName: { from: { transform: [{ translateX: 0 }] }, to: { transform: [{ translateX: -length }] } },
                animationDuration: `${Math.round(length / speed)}s`,
                animationIterationCount: 'infinite',
                animationTimingFunction: 'linear',
                animationPlayState: moving ? 'running' : 'paused',
              },
            ]}
          >
            {[0, 1].map((turn) =>
              shots.map(([style, width], n) => <Image key={`${turn}${n}`} source={art(style)} style={{ width, height: row, marginRight: GAP, borderRadius: 6, backgroundColor: color.raised }} contentFit="cover" />),
            )}
          </Animated.View>
        );
      })}
      <View style={styles.head} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, marginLeft: -1, backgroundColor: color.text },
});
