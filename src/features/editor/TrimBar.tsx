import { useRef, type ReactNode } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';

import { MIN_CLIP } from '@/core/planner';
import { MAX_PHOTO, sourceSpan } from '@/core/timeline';
import type { Clip, MediaItem } from '@/core/types';
import { SignalStrip } from '@/ui/SignalStrip';
import { color, radius } from '@/ui/theme';

const HEIGHT = 52;
const GRAB = 30;

export type Edge = 'start' | 'end' | 'window';

interface Props {
  clip: Clip;
  media: MediaItem;
  width: number;
  onBegin: () => void;
  onChange: (start: number, duration: number, edge: Edge) => void;
}

/**
 * El archivo entero con el tramo usado. Los extremos recortan y el centro desliza
 * la ventana por la toma sin cambiar su duración.
 */
export function TrimBar({ clip, media, width, onBegin, onChange }: Props) {
  const photo = media.kind === 'photo';
  const total = photo ? MAX_PHOTO : media.duration;
  const x = (clip.start / total) * width;
  const span = sourceSpan(clip);
  const w = Math.max(10, (span / total) * width);
  // La barra trabaja en segundos del original; fuera se usan los del montaje.
  const speed = span / clip.duration;
  const grip = {
    window: { start: clip.start, duration: span },
    shortest: MIN_CLIP * speed,
    width,
    total,
    onBegin,
    onChange: (start: number, length: number, edge: Edge) => onChange(start, length / speed, edge),
  };

  return (
    <View style={[styles.root, { width }]} accessibilityLabel="Recorte del clip">
      <View style={styles.signal} pointerEvents="none">
        <SignalStrip samples={media.samples} duration={total} width={width} height={HEIGHT - 12} windows={[grip.window]} />
      </View>
      {photo ? null : <Grip {...grip} edge="window" style={[styles.window, { left: x, width: w }]} />}
      <View pointerEvents="none" style={[styles.frame, { left: x, width: w }]} />
      {photo ? null : (
        <Grip {...grip} edge="start" style={[styles.grab, { left: x - GRAB / 2 }]}>
          <View style={styles.handle} />
        </Grip>
      )}
      <Grip {...grip} edge="end" style={[styles.grab, { left: x + w - GRAB / 2 }]}>
        <View style={styles.handle} />
      </Grip>
    </View>
  );
}

interface GripProps extends Pick<Props, 'width' | 'onBegin' | 'onChange'> {
  edge: Edge;
  window: { start: number; duration: number };
  shortest: number;
  total: number;
  style: StyleProp<ViewStyle>;
  children?: ReactNode;
}

/** Zona que se arrastra. Calcula siempre desde donde empezó el gesto, sin acumular error. */
function Grip({ edge, window, shortest, width, total, onBegin, onChange, style, children }: GripProps) {
  const origin = useRef({ pageX: 0, start: 0, duration: 0, moved: false });

  const grant = (e: GestureResponderEvent) => {
    origin.current = { pageX: e.nativeEvent.pageX, start: window.start, duration: window.duration, moved: false };
  };

  const move = (e: GestureResponderEvent) => {
    const from = origin.current;
    if (!from.moved) {
      from.moved = true;
      onBegin();
    }
    const delta = ((e.nativeEvent.pageX - from.pageX) / width) * total;
    const end = from.start + from.duration;
    if (edge === 'start') {
      const start = Math.max(0, Math.min(end - shortest, from.start + delta));
      onChange(start, end - start, edge);
    } else if (edge === 'end') {
      onChange(from.start, Math.max(shortest, Math.min(total - from.start, from.duration + delta)), edge);
    } else {
      onChange(Math.max(0, Math.min(total - from.duration, from.start + delta)), from.duration, edge);
    }
  };

  return (
    <View
      style={[grabbable, style]}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={grant}
      onResponderMove={move}
    >
      {children}
    </View>
  );
}

/** En web, evita que el navegador se quede el gesto para desplazar la página. */
const grabbable = { touchAction: 'none', userSelect: 'none', cursor: 'ew-resize' } as unknown as ViewStyle;

const styles = StyleSheet.create({
  root: { height: HEIGHT, backgroundColor: color.surface, borderRadius: radius.s, alignSelf: 'center' },
  signal: { position: 'absolute', left: 0, right: 0, bottom: 0, borderRadius: radius.s, overflow: 'hidden' },
  window: { position: 'absolute', top: 0, bottom: 0 },
  frame: { position: 'absolute', top: 0, bottom: 0, borderWidth: 2, borderColor: color.text, borderRadius: radius.s },
  grab: { position: 'absolute', top: 0, bottom: 0, width: GRAB, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 6, height: 26, borderRadius: 3, backgroundColor: color.text },
});
