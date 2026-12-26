import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

/** La curva de iOS: arranca deprisa y se posa. */
export const settle = cubicBezier(0.32, 0.72, 0, 1);

/** Contenido que sustituye a otro: sube un poco mientras aparece. Para repetirlo, cambia su `key`. */
export function Appear({ rise = 8, delay = 0, style, children }: { rise?: number; /** Milisegundos. */ delay?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const still = useReducedMotion();
  return (
    <Animated.View
      style={[
        style,
        !still && {
          animationName: { from: { opacity: 0, transform: [{ translateY: rise }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } },
          animationDuration: '320ms',
          animationDelay: `${delay}ms`,
          animationTimingFunction: settle,
          animationFillMode: 'backwards',
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
