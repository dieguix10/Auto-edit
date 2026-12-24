import { useRef } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type ViewStyle } from 'react-native';

import type { OverlayItem } from '@/core/types';
import { tick } from '@/ui/haptics';
import { color } from '@/ui/theme';

import { layerBox } from './layers';

interface Gesture {
  id: string;
  touches: number;
  x: number;
  y: number;
  spread: number;
  angle: number;
  from: OverlayItem;
  moved: boolean;
  centered: boolean;
}

/** Zona invisible sobre la vista previa: se toca una capa para elegirla, se arrastra para moverla y se pellizca para girarla o cambiar su tamaño. */
export function LayerStage({
  width,
  height,
  items,
  selected,
  onSelect,
  onBegin,
  onChange,
}: {
  width: number;
  height: number;
  /** Solo las que se ven en este momento. */
  items: OverlayItem[];
  selected: string | null;
  onSelect: (id: string) => void;
  onBegin: () => void;
  onChange: (id: string, patch: Partial<OverlayItem>) => void;
}) {
  const gesture = useRef<Gesture | null>(null);
  const live = items.find((i) => i.id === selected);

  const read = (e: GestureResponderEvent) => {
    const { touches, pageX, pageY } = e.nativeEvent;
    const [a, b] = touches ?? [];
    if (!a || !b) return { touches: 1, x: pageX, y: pageY, spread: 1, angle: 0 };
    return { touches: 2, x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2, spread: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1, angle: Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) };
  };

  const grant = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    // Con el dedo encima de varias, gana la más cercana; si no se toca ninguna, se mueve la elegida.
    const near = items
      .map((item) => {
        const box = layerBox(item, width, height);
        const dx = Math.abs(locationX - item.x * width);
        const dy = Math.abs(locationY - item.y * height);
        return { item, distance: Math.hypot(dx, dy), inside: dx < box.w / 2 + 14 && dy < box.h / 2 + 14 };
      })
      .filter((n) => n.inside)
      .sort((a, b) => a.distance - b.distance)[0]?.item;
    const target = near ?? live;
    if (!target) return;
    if (target.id !== selected) onSelect(target.id);
    gesture.current = { id: target.id, ...read(e), from: target, moved: false, centered: false };
  };

  const move = (e: GestureResponderEvent) => {
    const g = gesture.current;
    if (!g) return;
    const now = read(e);
    if (now.touches !== g.touches) {
      // Al poner o levantar el segundo dedo se empieza de nuevo desde donde está.
      const from = items.find((i) => i.id === g.id);
      if (from) gesture.current = { ...g, ...now, from };
      return;
    }
    const dx = now.x - g.x;
    const dy = now.y - g.y;
    if (!g.moved) {
      if (Math.hypot(dx, dy) < 3 && now.touches === 1) return;
      g.moved = true;
      onBegin();
    }
    const snap = (v: number) => (Math.abs(v - 0.5) < 0.018 ? 0.5 : v);
    const x = snap(Math.max(0, Math.min(1, g.from.x + dx / width)));
    const y = snap(Math.max(0, Math.min(1, g.from.y + dy / height)));
    const centered = x === 0.5;
    if (centered && !g.centered) tick();
    g.centered = centered;
    const turn = now.touches === 2 ? g.from.turn + ((now.angle - g.angle) * 180) / Math.PI : g.from.turn;
    onChange(g.id, { x, y, size: Math.max(0.3, Math.min(4, (g.from.size * now.spread) / g.spread)), turn: Math.abs(turn) < 3 ? 0 : Math.round(((turn + 540) % 360) - 180) });
  };

  const box = live && layerBox(live, width, height);
  return (
    <View
      style={[styles.stage, { width, height }, touchless]}
      accessibilityLabel="Mover capas sobre el vídeo"
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={grant}
      onResponderMove={move}
    >
      {live && box ? (
        <View
          pointerEvents="none"
          style={[styles.box, { left: live.x * width - box.w / 2, top: live.y * height - box.h / 2, width: box.w, height: box.h, transform: [{ rotate: `${live.turn}deg` }] }]}
        />
      ) : null}
      {live?.x === 0.5 ? <View pointerEvents="none" style={[styles.guide, { left: width / 2 }]} /> : null}
    </View>
  );
}

const touchless = { touchAction: 'none', userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle;

const styles = StyleSheet.create({
  stage: { position: 'absolute', alignSelf: 'center', overflow: 'hidden' },
  box: { position: 'absolute', borderWidth: 1.5, borderRadius: 8, borderColor: color.beam },
  guide: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: color.beam, opacity: 0.6 },
});
