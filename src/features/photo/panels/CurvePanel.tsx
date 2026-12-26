import { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { addPoint, curveAt, isLine, movePoint, removePoint } from '@/core/photo/curve';
import type { CurveId, Point } from '@/core/photo/types';
import type { Histogram } from '@/engine/photoTypes';
import { Button } from '@/ui/Button';
import { tick } from '@/ui/haptics';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

import type { EditActions } from '../usePhotoEdit';

const TINT: Record<CurveId, string> = { rgb: color.text, r: '#FF6961', g: '#5BD67A', b: '#6AA5FF' };
const HEIGHT = 164;
const PAD = 12;
const GRAB = 26;

/** Curva de tonos: abajo a la izquierda los negros, arriba a la derecha los blancos. */
export function CurvePanel({ actions: { edit, begin, drag, set }, histogram }: { actions: EditActions; histogram: Histogram | null }) {
  const [id, setId] = useState<CurveId>('rgb');
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const gesture = useRef({ x: 0, y: 0, from: [0, 0] as Point, index: 0 });
  const curve = edit.curves[id];
  const [w, h] = [Math.max(1, width - PAD * 2), HEIGHT - PAD * 2];
  const at = ([x, y]: Point): Point => [PAD + x * w, PAD + (1 - y) * h];
  const value = curveAt(curve);
  const line = Array.from({ length: 65 }, (_, i) => at([i / 64, value(i / 64)]));
  const put = (next: Point[]) => drag((e) => ({ ...e, curves: { ...e.curves, [id]: next } }));

  const grant = ({ nativeEvent: { locationX, locationY, pageX, pageY } }: GestureResponderEvent) => {
    const near = curve.map((p, i) => ({ i, d: Math.hypot(at(p)[0] - locationX, at(p)[1] - locationY) })).sort((a, b) => a.d - b.d)[0];
    begin();
    let index = near.i;
    let list = curve;
    if (near.d > GRAB) {
      const x = Math.max(0, Math.min(1, (locationX - PAD) / w));
      const y = Math.max(0, Math.min(1, 1 - (locationY - PAD) / h));
      const added = addPoint(curve, [x, y]);
      [list, index] = [added.curve, added.index];
      put(list);
    }
    tick();
    gesture.current = { x: pageX, y: pageY, from: list[index], index };
    setActive(index);
  };
  const move = ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
    const { x, y, from, index } = gesture.current;
    drag((e) => ({ ...e, curves: { ...e.curves, [id]: movePoint(e.curves[id], index, [from[0] + (pageX - x) / w, from[1] - (pageY - y) / h]) } }));
  };

  const inner = active != null && active > 0 && active < curve.length - 1;
  return (
    <>
      <Segmented<CurveId>
        label="Canal"
        value={id}
        onChange={(next) => {
          setId(next);
          setActive(null);
        }}
        options={[
          { value: 'rgb', label: 'Luz' },
          { value: 'r', label: 'Rojo' },
          { value: 'g', label: 'Verde' },
          { value: 'b', label: 'Azul' },
        ]}
      />
      <View
        style={[styles.box, still]}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessibilityLabel="Curva de tonos"
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={grant}
        onResponderMove={move}
      >
        {width > 0 ? (
          <Svg width={width} height={HEIGHT} style={{ pointerEvents: 'none' } as never}>
            {histogram ? <Path d={hill(id === 'rgb' ? histogram.r.map((v, i) => v + histogram.g[i] + histogram.b[i]) : histogram[id], at)} fill={TINT[id]} fillOpacity={0.09} /> : null}
            {[0.25, 0.5, 0.75].map((t) => (
              <Path key={t} d={`M${at([t, 0]).join(' ')}L${at([t, 1]).join(' ')}M${at([0, t]).join(' ')}L${at([1, t]).join(' ')}`} stroke="#FFFFFF" strokeOpacity={0.07} />
            ))}
            <Line x1={at([0, 0])[0]} y1={at([0, 0])[1]} x2={at([1, 1])[0]} y2={at([1, 1])[1]} stroke="#FFFFFF" strokeOpacity={0.16} strokeDasharray="3 4" />
            <Path d={line.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')} stroke={TINT[id]} strokeWidth={2} fill="none" />
            {curve.map((p, i) => (
              <Circle key={i} cx={at(p)[0]} cy={at(p)[1]} r={i === active ? 8 : 6} fill={i === active ? TINT[id] : color.raised} stroke={TINT[id]} strokeWidth={2} />
            ))}
          </Svg>
        ) : null}
      </View>
      <View style={styles.foot}>
        <Text variant="small" tone="faint" style={{ flex: 1 }}>
          {inner ? 'Arrástralo para dar o quitar luz en esos tonos.' : 'Toca la línea para añadir un punto.'}
        </Text>
        {inner ? (
          <Button
            label="Quitar punto"
            kind="secondary"
            style={styles.small}
            onPress={() => {
              set((e) => ({ ...e, curves: { ...e.curves, [id]: removePoint(e.curves[id], active) } }));
              setActive(null);
            }}
          />
        ) : !isLine(curve) ? (
          <Button
            label="Poner recta"
            kind="secondary"
            style={styles.small}
            onPress={() =>
              set((e) => ({
                ...e,
                curves: {
                  ...e.curves,
                  [id]: [
                    [0, 0],
                    [1, 1],
                  ],
                },
              }))
            }
          />
        ) : null}
      </View>
    </>
  );
}

/** Silueta del reparto de luz. */
export function hill(bins: number[], at: (p: Point) => Point): string {
  // El tope lo marca el quinto más alto: un cielo quemado aplastaría todo lo demás.
  const top = [...bins].sort((a, b) => b - a)[4] || 1;
  const points = bins.map((v, i) => at([i / (bins.length - 1), Math.min(1, Math.sqrt(v / top))]));
  return `M${at([0, 0]).join(' ')}${points.map(([x, y]) => `L${x.toFixed(1)} ${y.toFixed(1)}`).join('')}L${at([1, 0]).join(' ')}Z`;
}

const still = { touchAction: 'none', userSelect: 'none', cursor: 'pointer' } as unknown as ViewStyle;

const styles = StyleSheet.create({
  box: { height: HEIGHT, borderRadius: radius.m, backgroundColor: color.surface },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 38 },
  small: { height: 38, paddingHorizontal: 14 },
});
