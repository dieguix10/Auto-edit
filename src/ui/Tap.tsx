import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props extends Omit<PressableProps, 'style'> {
  /** Cómo responde al ratón: 'main' es un botón claro y 'round' uno que solo es un dibujo. */
  look?: 'main' | 'round';
  /** Atajo de teclado que hace lo mismo. */
  keys?: string;
  style?: StyleProp<AnimatedStyle<ViewStyle>>;
}

/** Superficie pulsable con la respuesta táctil común a toda la app. */
export function Tap({ style, look, keys, disabled, onPressIn, onPressOut, children, accessibilityState, ...rest }: Props) {
  const { checked, selected, expanded } = accessibilityState ?? {};
  const pressed = useSharedValue(0);
  const still = useReducedMotion();
  const animated = useAnimatedStyle(() => ({
    opacity: 1 - pressed.value * 0.25,
    transform: [{ scale: still ? 1 : 1 - pressed.value * 0.025 }],
  }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      disabled={disabled}
      // La web solo entiende estos nombres; en el iPhone equivalen a `accessibilityState`.
      aria-disabled={disabled ? true : undefined}
      aria-checked={checked}
      aria-selected={selected}
      aria-expanded={expanded}
      onPressIn={(e) => {
        pressed.value = withTiming(1, { duration: 90 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.value = withTiming(0, { duration: 180 });
        onPressOut?.(e);
      }}
      {...({ dataSet: { tap: look ?? 'plain', keys } } as object)}
      {...rest}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}
