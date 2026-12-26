import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';

import type { Preferences } from '@/data/preferences';
import { tick } from '@/ui/haptics';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius } from '@/ui/theme';

const MODES: { id: Preferences['home']; label: string }[] = [
  { id: 'video', label: 'Vídeo' },
  { id: 'photos', label: 'Fotos' },
];
const WIDTH = 68;

/** Vídeo o fotos, como en la cámara: decide todo lo que enseña la portada. */
export function ModeSwitch({ value, onChange }: { value: Preferences['home']; onChange: (mode: Preferences['home']) => void }) {
  const still = useReducedMotion();
  const at = MODES.findIndex((m) => m.id === value) * WIDTH;
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: still ? at : withTiming(at, { duration: 220 }) }] }));
  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel="Qué quieres editar">
      <Animated.View style={[styles.knob, knob]} />
      {MODES.map((m) => (
        <Tap
          key={m.id}
          accessibilityRole="radio"
          accessibilityState={{ checked: m.id === value }}
          hitSlop={{ top: 6, bottom: 6 }}
          onPress={() => {
            if (m.id === value) return;
            tick();
            onChange(m.id);
          }}
          style={styles.item}
        >
          <Text variant="label" tone={m.id === value ? 'onLight' : 'text'}>
            {m.label}
          </Text>
        </Tap>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', padding: 3, borderRadius: radius.full, backgroundColor: 'rgba(20,20,22,0.55)', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' } as ViewStyle,
  knob: { position: 'absolute', left: 3, top: 3, width: WIDTH, height: 32, borderRadius: 16, backgroundColor: color.text },
  item: { width: WIDTH, height: 32, alignItems: 'center', justifyContent: 'center' },
});
