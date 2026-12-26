import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import type { StyleId } from '@/core/types';
import { art, lookArt, type LookArt } from '@/data/art';
import { color } from '@/ui/theme';

interface Size {
  width: number;
  height: number;
  /** Solo se mueve la que se está mirando. */
  active: boolean;
}

/** Ilustración de un estilo, con un acercamiento muy lento. */
export function Poster({ id, width, height, active }: Size & { id: StyleId }) {
  const still = useReducedMotion();
  return (
    <Animated.View
      style={[
        { width, height, transformOrigin: '50% 35%' },
        active &&
          !still && {
            animationName: { from: { transform: [{ scale: 1 }] }, to: { transform: [{ scale: 1.09 }] } },
            animationDuration: '14s',
            animationIterationCount: 'infinite',
            animationDirection: 'alternate',
            animationTimingFunction: 'ease-in-out',
          },
      ]}
    >
      <Image source={art(id)} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={200} />
    </Animated.View>
  );
}

/** Antes a la derecha y después a la izquierda, con la línea que va y viene. */
export function Wipe({ id, width, height, active }: Size & { id: LookArt }) {
  const still = useReducedMotion();
  const [before, after] = lookArt(id);
  const [near, far] = [width * 0.16, width * 0.86];
  // La ventana va hacia un lado y la foto de dentro hacia el otro lo mismo: solo se mueve el corte.
  const slide = (sign: 1 | -1) =>
    active && !still
      ? ({
          animationName: {
            '0%': { transform: [{ translateX: sign * near }] },
            '12%': { transform: [{ translateX: sign * near }] },
            '88%': { transform: [{ translateX: sign * far }] },
            '100%': { transform: [{ translateX: sign * far }] },
          },
          animationDuration: '4.5s',
          animationIterationCount: 'infinite',
          animationDirection: 'alternate',
          animationTimingFunction: 'ease-in-out',
        } as const)
      : { transform: [{ translateX: sign * width * 0.5 }] };
  const size = { width, height };
  return (
    <View style={[size, { overflow: 'hidden' }]}>
      <Image source={after} style={[StyleSheet.absoluteFill, size]} contentFit="cover" contentPosition="top" transition={200} />
      <Animated.View style={[StyleSheet.absoluteFill, size, { overflow: 'hidden' }, slide(1)]}>
        <Animated.View style={[size, slide(-1)]}>
          <Image source={before} style={size} contentFit="cover" contentPosition="top" transition={200} />
        </Animated.View>
        <View style={styles.cut} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  cut: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: color.text },
});
