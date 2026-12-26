import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import type { ArtId } from '@/core/types';
import { art } from '@/data/art';
import { space } from '@/ui/theme';

import { DRIFT } from './layout';

/** Lo que dura cada plano, en segundos: desiguales, como en un montaje a ritmo. */
const SHOTS: { id: ArtId; seconds: number }[] = [
  { id: 'memories', seconds: 3.4 },
  { id: 'sail', seconds: 2.6 },
  { id: 'sport', seconds: 1.8 },
  { id: 'canyon', seconds: 3 },
  { id: 'pets', seconds: 2.4 },
];
const TOTAL = SHOTS.reduce((sum, s) => sum + s.seconds, 0);
const DISSOLVE = 0.7;

/** Segundo en el que entra cada plano. */
const CUTS = SHOTS.map((_, i) => SHOTS.slice(0, i).reduce((sum, s) => sum + s.seconds, 0));

const percent = (seconds: number) => `${((seconds / TOTAL) * 100).toFixed(2)}%` as `${number}%`;
const loop = { animationDuration: `${TOTAL}s`, animationIterationCount: 'infinite', animationTimingFunction: 'linear' } as const;

/**
 * Lo que hace «AutoCut decide», enseñado: un montaje corto con sus cortes en la línea de abajo.
 * El primer plano está siempre debajo; los demás aparecen encima, y el último se retira para volver a empezar.
 */
export function Montage({ width, height, active }: { width: number; height: number; active: boolean }) {
  const still = useReducedMotion();
  const play = { ...loop, animationPlayState: active ? 'running' : 'paused' } as const;
  return (
    <View style={{ width, height }}>
      {SHOTS.map(({ id, seconds }, i) => {
        const from = CUTS[i];
        const to = from + seconds;
        const last = i === SHOTS.length - 1;
        const shown = {
          '0%': { opacity: 0 },
          [percent(from - DISSOLVE)]: { opacity: 0 },
          [percent(from)]: { opacity: 1 },
          // El siguiente ya lo tapa por completo cuando se quita.
          [percent(last ? to - DISSOLVE : to)]: { opacity: 1 },
          ...(last ? null : { [percent(to + 0.02)]: { opacity: 0 } }),
          '100%': { opacity: 0 },
        };
        return (
          <Animated.View key={id} style={[StyleSheet.absoluteFill, i > 0 && (still ? { opacity: 0 } : { opacity: 0, animationName: shown, ...play })]}>
            <Image source={art(id)} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
          </Animated.View>
        );
      })}
      <View style={styles.line}>
        <Cuts tint="rgba(255,255,255,0.38)" />
        {/* La misma línea en blanco, descubierta de izquierda a derecha. */}
        {still ? null : (
          <Animated.View style={[styles.done, { animationName: { from: { transform: [{ translateX: '-100%' }] }, to: { transform: [{ translateX: '0%' }] } }, ...play }]}>
            <Animated.View style={{ flex: 1, animationName: { from: { transform: [{ translateX: '100%' }] }, to: { transform: [{ translateX: '0%' }] } }, ...play }}>
              <Cuts tint="#FFFFFF" />
            </Animated.View>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

function Cuts({ tint }: { tint: string }) {
  return (
    <View style={styles.cuts}>
      {SHOTS.map((s) => (
        <View key={s.id} style={{ flex: s.seconds, height: 3, borderRadius: 1.5, backgroundColor: tint }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // La imagen es algo más ancha que su marco: el margen cuenta desde el marco.
  line: { position: 'absolute', left: DRIFT + space.l, right: DRIFT + space.l, bottom: space.l, height: 3, overflow: 'hidden' },
  done: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  cuts: { flexDirection: 'row', gap: 4 },
});
