import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

const PASS = {
  from: { transform: [{ translateX: '-190%' }, { skewX: '-18.4deg' }] },
  to: { transform: [{ translateX: '390%' }, { skewX: '-18.4deg' }] },
};

/**
 * Una franja con la inclinación del corte de la marca que cruza la superficie que la contiene.
 * Tenue sobre los huecos que esperan su imagen; `scan`, sobre una imagen que se está mirando de verdad.
 */
export function Sweep({ scan, times = 8 }: { scan?: boolean; /** Pasadas. Un archivo que no se abre no puede parecer que sigue cargando para siempre. */ times?: number | 'infinite' }) {
  const still = useReducedMotion();
  if (still) return null;
  return (
    <View style={styles.box} pointerEvents="none" accessibilityElementsHidden>
      <Animated.View
        style={[
          styles.band,
          scan ? styles.scan : styles.soft,
          { animationName: PASS, animationDuration: scan ? '2.2s' : '1.7s', animationTimingFunction: 'ease-in-out', animationIterationCount: scan ? 'infinite' : times, animationFillMode: 'both' },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  band: { position: 'absolute', left: 0, top: '-5%', bottom: '-5%', width: '34%' },
  soft: { backgroundColor: 'rgba(255,255,255,0.05)' },
  scan: { backgroundColor: 'rgba(180,210,255,0.2)', borderRightWidth: 1.5, borderRightColor: 'rgba(255,255,255,0.85)' },
});
