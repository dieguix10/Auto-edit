import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import { WHEELS } from '@/core/photo/edit';
import { hueColor } from '@/core/photo/oklab';
import type { Wheel, WheelId } from '@/core/photo/types';
import { tick } from '@/ui/haptics';
import { Segmented } from '@/ui/Segmented';
import { signed, Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { color, space } from '@/ui/theme';

import type { EditActions } from '../usePhotoEdit';

const SIZE = 168;
const R = SIZE / 2 - 10;
const STEP = 7.5;

/** Etalonaje: un tinte distinto para las sombras, los medios y las luces. */
export function WheelsPanel({ actions: { edit, begin, drag } }: { actions: EditActions }) {
  const [id, setId] = useState<WheelId>('shadows');
  const wheel = edit.wheels[id];
  const start = useRef({ x: 0, y: 0, px: 0, py: 0 });
  const put = (change: Partial<Wheel>) => drag((e) => ({ ...e, wheels: { ...e.wheels, [id]: { ...e.wheels[id], ...change } } }));

  const toWheel = (x: number, y: number) => {
    const far = Math.hypot(x, y) / R;
    put({ hue: Math.round((Math.atan2(-y, x) * 180) / Math.PI + 360) % 360, amount: far < 0.06 ? 0 : Math.round(Math.min(1, far) * 100) / 100 });
  };
  const grant = ({ nativeEvent: { locationX, locationY, pageX, pageY } }: GestureResponderEvent) => {
    begin();
    tick();
    const [x, y] = [locationX - SIZE / 2, locationY - SIZE / 2];
    start.current = { x, y, px: pageX, py: pageY };
    toWheel(x, y);
  };
  const move = ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => toWheel(start.current.x + pageX - start.current.px, start.current.y + pageY - start.current.py);

  const wedges = useMemo(
    () =>
      Array.from({ length: 360 / STEP }, (_, i) => {
        const at = (deg: number) => `${(SIZE / 2 + Math.cos((deg * Math.PI) / 180) * R).toFixed(2)} ${(SIZE / 2 - Math.sin((deg * Math.PI) / 180) * R).toFixed(2)}`;
        return <Path key={i} d={`M${SIZE / 2} ${SIZE / 2}L${at(i * STEP - 0.4)}A${R} ${R} 0 0 0 ${at((i + 1) * STEP + 0.4)}Z`} fill={hueColor((i + 0.5) * STEP)} />;
      }),
    [],
  );
  const angle = (wheel.hue * Math.PI) / 180;
  const [kx, ky] = [SIZE / 2 + Math.cos(angle) * wheel.amount * R, SIZE / 2 - Math.sin(angle) * wheel.amount * R];
  const name = WHEELS.find((w) => w.id === id)!.name.toLowerCase();
  return (
    <>
      <Segmented<WheelId> label="Zona" value={id} onChange={setId} options={WHEELS.map((w) => ({ value: w.id, label: w.name }))} />
      <View style={styles.row}>
        <View
          style={[{ width: SIZE, height: SIZE }, still]}
          accessibilityLabel={`Tinte de ${name}`}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={grant}
          onResponderMove={move}
        >
          <Svg width={SIZE} height={SIZE} style={{ pointerEvents: 'none' } as never}>
            <Defs>
              <RadialGradient id="centro" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#77777D" stopOpacity={1} />
                <Stop offset="1" stopColor="#77777D" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="#77777D" />
            {wedges}
            <Circle cx={SIZE / 2} cy={SIZE / 2} r={R + 1} fill="url(#centro)" />
            <Circle cx={SIZE / 2} cy={SIZE / 2} r={2} fill="#FFFFFF" fillOpacity={0.6} />
            <Circle cx={kx} cy={ky} r={9} fill={wheel.amount > 0 ? hueColor(wheel.hue, 0.13 * wheel.amount) : '#77777D'} stroke="#FFFFFF" strokeWidth={2.5} />
          </Svg>
        </View>
        <View style={{ flex: 1, gap: space.m }}>
          <Text variant="small" tone="faint">
            {wheel.amount > 0 ? `Tinte al ${Math.round(wheel.amount * 100)} %` : 'Arrastra el punto hacia un color.'}
          </Text>
          <Slider label="Luz" value={wheel.light} min={-1} max={1} origin={0} format={signed} onBegin={begin} onChange={(light) => put({ light })} />
          <Slider label="Balance" value={edit.balance} min={-1} max={1} origin={0} format={signed} onBegin={begin} onChange={(balance) => drag((e) => ({ ...e, balance }))} />
        </View>
      </View>
      <Slider label="Fuerza del tinte" value={wheel.amount} min={0} max={1} onBegin={begin} onChange={(amount) => put({ amount })} />
    </>
  );
}

const still = { touchAction: 'none', userSelect: 'none', cursor: 'pointer' } as unknown as ViewStyle;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.gutter, borderColor: color.line },
});
