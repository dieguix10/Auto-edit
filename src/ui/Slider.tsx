import { useRef, useState } from 'react';
import { StyleSheet, View, type AccessibilityActionEvent, type GestureResponderEvent, type ViewStyle } from 'react-native';

import { tick } from './haptics';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, space } from './theme';

const KNOB = 22;

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Valor al que vuelve al tocar la cifra. */
  origin?: number;
  format?: (value: number) => string;
  /** Al empezar a arrastrar; sirve para guardar un punto de deshacer. */
  onBegin?: () => void;
  onChange: (value: number) => void;
}

/** Control continuo. Se arrastra desde cualquier punto de la barra y se toca la cifra para restablecerlo. */
export function Slider({ label, value, min, max, step = 0.01, origin = min, format = percent, onBegin, onChange }: Props) {
  const [width, setWidth] = useState(0);
  const gesture = useRef({ pageX: 0, value: 0, moved: false });
  const track = Math.max(1, width - KNOB);
  const at = (v: number) => ((v - min) / (max - min)) * track + KNOB / 2;

  const commit = (raw: number) => {
    const stepped = Math.round((raw - min) / step) * step + min;
    // Un poco de imán en el origen: volver a cero exacto a pulso es casi imposible.
    const near = origin > min && origin < max && Math.abs(stepped - origin) < (max - min) * 0.025 ? origin : stepped;
    const next = Math.round(Math.max(min, Math.min(max, near)) * 1000) / 1000;
    if (next === value) return;
    if (next === origin && origin > min) tick();
    onChange(next);
  };

  const grant = (e: GestureResponderEvent) => {
    const { pageX, locationX } = e.nativeEvent;
    // Si se toca lejos del botón, salta hasta ahí; si se toca encima, no se mueve hasta arrastrar.
    const far = Number.isFinite(locationX) && Math.abs(locationX - at(value)) > KNOB;
    const start = far ? min + ((locationX - KNOB / 2) / track) * (max - min) : value;
    gesture.current = { pageX, value: start, moved: true };
    onBegin?.();
    if (far) commit(start);
  };
  const move = (e: GestureResponderEvent) => {
    commit(gesture.current.value + ((e.nativeEvent.pageX - gesture.current.pageX) / track) * (max - min));
  };
  const nudge = (e: AccessibilityActionEvent) => {
    onBegin?.();
    commit(value + (e.nativeEvent.actionName === 'increment' ? 1 : -1) * Math.max(step, (max - min) / 20));
  };

  // Los ajustes con signo crecen desde el centro; el resto, desde la izquierda.
  const zero = at(Math.max(min, 0) === min ? min : 0);
  const from = Math.min(at(value), zero);
  const length = Math.abs(at(value) - zero);
  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text variant="small" tone="dim">
          {label}
        </Text>
        <Tap
          disabled={value === origin}
          hitSlop={10}
          accessibilityLabel={`Restablecer ${label.toLowerCase()}`}
          onPress={() => {
            onBegin?.();
            onChange(origin);
          }}
        >
          <Text variant="time" tone={value === origin ? 'faint' : 'text'}>
            {format(value)}
          </Text>
        </Tap>
      </View>
      <View
        style={[styles.area, draggable]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value, text: format(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={nudge}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={grant}
        onResponderMove={move}
      >
        <View style={styles.track} pointerEvents="none" />
        {width > 0 ? (
          <>
            <View style={[styles.fill, { left: from, width: length }]} pointerEvents="none" />
            <View style={[styles.knob, { left: at(value) - KNOB / 2 }]} pointerEvents="none" />
          </>
        ) : null}
      </View>
    </View>
  );
}

const percent = (v: number) => `${Math.round(v * 100)} %`;
/** Con signo, para los ajustes que suben y bajan desde cero. */
export const signed = (v: number) => (v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))}`);

/** En web, evita que el navegador se quede el gesto para desplazar la página. */
const draggable = { touchAction: 'pan-y', userSelect: 'none', cursor: 'pointer' } as unknown as ViewStyle;

const styles = StyleSheet.create({
  root: { gap: 2 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  area: { height: 36, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, marginHorizontal: space.xs, backgroundColor: color.pressed },
  fill: { position: 'absolute', height: 4, borderRadius: 2, backgroundColor: color.beam },
  knob: { position: 'absolute', width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: color.text },
});
