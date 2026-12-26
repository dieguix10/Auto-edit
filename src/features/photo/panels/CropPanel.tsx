import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { NO_CROP } from '@/core/photo/edit';
import { fitCrop, mirror, rotateQuarter, withAspect, type Size } from '@/core/photo/geometry';
import type { Crop } from '@/core/photo/types';
import type { PhotoLab } from '@/engine/photoTypes';
import { Button, IconButton } from '@/ui/Button';
import { Chips } from '@/ui/Chips';
import { signed, Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

import type { EditActions } from '../usePhotoEdit';

const ASPECTS: { value: string; label: string; aspect: Crop['aspect'] }[] = [
  { value: 'free', label: 'Libre', aspect: null },
  { value: 'original', label: 'Original', aspect: 'original' },
  { value: '1', label: '1:1', aspect: 1 },
  { value: '4:5', label: '4:5', aspect: 4 / 5 },
  { value: '9:16', label: '9:16', aspect: 9 / 16 },
  { value: '3:4', label: '3:4', aspect: 3 / 4 },
  { value: '2:3', label: '2:3', aspect: 2 / 3 },
  { value: '3:2', label: '3:2', aspect: 3 / 2 },
  { value: '4:3', label: '4:3', aspect: 4 / 3 },
  { value: '16:9', label: '16:9', aspect: 16 / 9 },
];

const degrees = (v: number) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1).replace('.', ',')}°`;

/** El recuadro más grande posible con esa inclinación, para que enderezar y volver a cero no deje la foto encogida. */
const widest = (size: Size, crop: Crop): Crop => withAspect(size, fitCrop(size, { ...crop, x: 0, y: 0, w: 1, h: 1 }), crop.aspect);
const nearly = (a: Crop, b: Crop) => Math.abs(a.w - b.w) < 0.004 && Math.abs(a.h - b.h) < 0.004;

export function CropPanel({ actions: { edit, begin, drag, set }, lab }: { actions: EditActions; lab: PhotoLab }) {
  const { crop } = edit;
  const size = { width: lab.width, height: lab.height };
  /** Encuadre al empezar el gesto: encoger sobre lo ya encogido dejaría la foto en nada. */
  const from = useRef<{ crop: Crop; whole: boolean }>({ crop, whole: true });
  const [note, setNote] = useState<string | null>(null);
  const change = (next: (c: Crop) => Crop) => {
    setNote(null);
    set((e) => ({ ...e, crop: next(e.crop) }));
  };
  const start = () => {
    setNote(null);
    from.current = { crop, whole: nearly(crop, widest(size, crop)) };
    begin();
  };
  const bend = (part: Partial<Crop>) => {
    const { crop: before, whole } = from.current;
    const next = { ...before, ...part };
    drag((e) => ({ ...e, crop: whole ? widest(size, next) : fitCrop(size, next) }));
  };
  const level = () => {
    const angle = lab.level(crop);
    if (angle == null) return setNote('No hay ninguna línea clara con la que enderezarla. Hazlo con la barra.');
    if (Math.abs(angle - crop.angle) < 0.15) return setNote('Ya está recta.');
    const whole = nearly(crop, widest(size, crop));
    change((c) => (whole ? widest(size, { ...c, angle }) : fitCrop(size, { ...c, angle })));
  };
  const active = ASPECTS.find((a) => a.aspect === crop.aspect || (typeof a.aspect === 'number' && typeof crop.aspect === 'number' && Math.abs(a.aspect - crop.aspect) < 0.001));
  return (
    <>
      <Chips label="Proporción" value={active?.value ?? 'free'} onChange={(v) => change((c) => withAspect(size, c, ASPECTS.find((a) => a.value === v)!.aspect))} options={ASPECTS} />
      <View style={styles.tools}>
        <IconButton icon="rotate" label="Girar a la derecha" style={styles.tool} onPress={() => change((c) => rotateQuarter(size, c))} />
        <IconButton icon="flip" label="Espejo" style={styles.tool} onPress={() => change((c) => fitCrop(size, mirror(c)))} />
        <Button label="Enderezar sola" icon="level" kind="secondary" style={styles.auto} onPress={level} />
      </View>
      {note ? (
        <Text variant="small" tone="dim">
          {note}
        </Text>
      ) : null}
      <Slider label="Inclinación" value={crop.angle} min={-45} max={45} step={0.1} origin={0} format={degrees} onBegin={start} onChange={(angle) => bend({ angle })} />
      <Slider label="Perspectiva vertical" value={crop.vertical} min={-1} max={1} origin={0} format={signed} onBegin={start} onChange={(vertical) => bend({ vertical })} />
      <Slider label="Perspectiva horizontal" value={crop.horizontal} min={-1} max={1} origin={0} format={signed} onBegin={start} onChange={(horizontal) => bend({ horizontal })} />
      <Button label="Volver a la foto entera" kind="plain" onPress={() => change(() => NO_CROP)} />
    </>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', gap: space.s },
  tool: { width: 52, backgroundColor: color.raised, borderRadius: radius.full },
  auto: { flex: 1, height: 44 },
});
