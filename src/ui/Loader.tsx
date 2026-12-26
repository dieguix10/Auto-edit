import { View } from 'react-native';
import Animated, { useReducedMotion, type CSSAnimationKeyframes } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { color } from './theme';

const CLOSED = [{ translateX: '-12.5%' }, { translateY: '12.5%' }] as const;
const OPEN = [{ translateX: '9%' }, { translateY: '-9%' }] as const;
const CUT = {
  '0%': { transform: CLOSED, animationTimingFunction: 'ease-in-out' },
  '12%': { transform: CLOSED, animationTimingFunction: 'ease-out' },
  '45%': { transform: OPEN, animationTimingFunction: 'ease-in-out' },
  '65%': { transform: OPEN, animationTimingFunction: 'ease-in-out' },
  '100%': { transform: CLOSED },
} as unknown as CSSAnimationKeyframes;
const BREATHE = { from: { opacity: 1 }, to: { opacity: 0.35 } };

/** Espera corta: la marca se corta y se vuelve a cerrar. Con el movimiento reducido solo respira. */
export function Loader({ size = 22, label = 'Cargando' }: { size?: number; label?: string }) {
  const still = useReducedMotion();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Path d="M8 18 H34 L22 54 H8 Z" fill={color.text} />
      </Svg>
      <Animated.View
        style={[
          { position: 'absolute', width: size, height: size },
          still
            ? { animationName: BREATHE, animationDuration: '0.9s', animationIterationCount: 'infinite', animationDirection: 'alternate' }
            : { animationName: CUT, animationDuration: '1.3s', animationIterationCount: 'infinite' },
        ]}
      >
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Path d="M42 10 H56 V46 H30 Z" fill={color.beam} />
        </Svg>
      </Animated.View>
    </View>
  );
}
