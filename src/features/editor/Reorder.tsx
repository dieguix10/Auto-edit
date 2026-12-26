import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { clamp } from '@/core/timeline';
import type { Clip, MediaItem } from '@/core/types';
import { MediaThumb } from '@/ui/MediaThumb';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

/** Al mover un clip todos ocupan lo mismo: así caben más y se ve bien dónde cae. */
export const CELL = 58;
const SIZE = 52;

/** Clip que se ha levantado de la tira. Todo en píxeles desde el borde izquierdo. */
export interface Lift {
  id: string;
  index: number;
  /** El dedo, ahora y al levantarlo. */
  x: number;
  from: number;
  /** Dónde empieza la primera casilla. */
  base: number;
}

export const landing = ({ x, base }: Pick<Lift, 'x' | 'base'>, count: number) => clamp(Math.floor((x - base) / CELL), 0, count - 1);

/** La tira en casillas, con un clip en el aire. */
export function Reorder({ lift, clips, media, width }: { lift: Lift; clips: Clip[]; media: MediaItem[]; width: number }) {
  const target = landing(lift, clips.length);
  return (
    <View style={styles.root} pointerEvents="none">
      {clips.map((clip, i) => {
        const held = i === lift.index;
        const slot = i < lift.index ? i + (i >= target ? 1 : 0) : i - (i <= target ? 1 : 0);
        const x = held ? lift.x - CELL / 2 : lift.base + slot * CELL;
        if (x < -CELL || x > width) return null;
        return (
          <Animated.View
            key={clip.id}
            style={[
              styles.cell,
              held ? styles.held : slides,
              { transform: [{ translateX: x + (CELL - SIZE) / 2 }, { scale: held ? 1.12 : 1 }] },
            ]}
          >
            <MediaThumb quiet media={media.find((m) => m.id === clip.mediaId)} time={clip.start} style={StyleSheet.absoluteFill} />
          </Animated.View>
        );
      })}
      <Text variant="small" tone="dim" style={styles.hint}>
        Suéltalo en su sitio · {target + 1} de {clips.length}
      </Text>
    </View>
  );
}

const slides = { opacity: 0.7, transitionProperty: 'transform', transitionDuration: 160, transitionTimingFunction: 'ease-out' } as const;

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: color.bg },
  cell: { position: 'absolute', left: 0, top: 18, width: SIZE, height: SIZE, borderRadius: radius.s, overflow: 'hidden', backgroundColor: color.raised },
  held: { zIndex: 1, borderWidth: 2, borderColor: color.text },
  hint: { position: 'absolute', left: 0, right: 0, bottom: space.xs, textAlign: 'center' },
});
