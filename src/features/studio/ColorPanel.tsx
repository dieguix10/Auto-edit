import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DEFAULT_COLOR, isColorChanged, KEEP_HUES, LOOK_ORDER, LOOKS, parseCube } from '@/core/color';
import type { ColorSettings, MediaItem } from '@/core/types';
import { importFile } from '@/data/mediaStore';
import { openFile } from '@/data/openFile';
import { engine } from '@/engine/engine';
import { errorMessage } from '@/engine/types';
import { Button, IconButton } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Notice } from '@/ui/Notice';
import { signed, Slider } from '@/ui/Slider';
import { Swatches } from '@/ui/Swatches';
import { Text } from '@/ui/Text';
import { color as palette, radius, space } from '@/ui/theme';

import { SampleStrip } from './SampleStrip';
import type { PanelProps } from './types';
import { useSamples, type Variants } from './useSamples';

const VARIANTS: Variants = LOOK_ORDER.map((look) => [look, { color: { look } }]);

const FINE: { key: 'exposure' | 'contrast' | 'shadows' | 'highlights' | 'saturation' | 'warmth'; label: string }[] = [
  { key: 'exposure', label: 'Exposición' },
  { key: 'contrast', label: 'Contraste' },
  { key: 'shadows', label: 'Sombras' },
  { key: 'highlights', label: 'Luces' },
  { key: 'saturation', label: 'Saturación' },
  { key: 'warmth', label: 'Temperatura' },
];

export function ColorPanel({ settings, set, drag, begin, sample }: PanelProps & { sample: { media: MediaItem | undefined; time: number } }) {
  const { color } = settings;
  const [error, setError] = useState<string | null>(null);
  const samples = useSamples(sample.media, sample.time, VARIANTS);
  const patch = (p: Partial<ColorSettings>) => ({ color: { ...color, ...p } });

  const importLut = async () => {
    setError(null);
    const picked = await openFile();
    if (!picked) return;
    try {
      parseCube(await picked.file.text());
      const { ref } = await importFile({ uri: '', name: picked.name, file: picked.file });
      set(patch({ lut: { ref, name: picked.name.replace(/\.cube$/i, '') }, amount: 1 }));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (!engine.canColor) return <Notice>Este navegador no da acceso a la tarjeta gráfica, y el color la necesita. El resto de la app funciona igual.</Notice>;
  return (
    <View style={{ gap: space.l }}>
      <SampleStrip
        label="Aspecto"
        value={color.look}
        samples={samples}
        onChange={(look) => set(patch({ look, ...(color.look === 'natural' && !color.lut ? { amount: 1 } : null) }))}
        options={LOOK_ORDER.map((value) => ({ value, name: LOOKS[value].name }))}
      />
      {color.look !== 'natural' || color.lut ? (
        <Slider label="Intensidad" value={color.amount} min={0} max={1} origin={1} onBegin={begin} onChange={(amount) => drag(patch({ amount }))} />
      ) : null}
      <Slider label="Igualar la luz y el tono entre tomas" value={color.match} min={0} max={1} origin={0.5} onBegin={begin} onChange={(match) => drag(patch({ match }))} />
      <Field label="Dejar un solo color" note={color.keep == null ? undefined : 'El resto queda en blanco y negro.'}>
        <Swatches label="Dejar un solo color" none="Todos los colores" options={KEEP_HUES.map((k) => ({ value: k.hue, name: k.name, color: k.color }))} value={color.keep} onChange={(keep) => set(patch({ keep }))} />
      </Field>
      {FINE.map(({ key, label }) => (
        <Slider key={key} label={label} value={color[key]} min={-1} max={1} origin={0} format={signed} onBegin={begin} onChange={(v) => drag(patch({ [key]: v }))} />
      ))}
      <Slider label="Nitidez" value={color.detail} min={0} max={1} onBegin={begin} onChange={(detail) => drag(patch({ detail }))} />
      <Slider label="Viñeta" value={color.vignette} min={0} max={1} onBegin={begin} onChange={(vignette) => drag(patch({ vignette }))} />
      <Slider label="Grano" value={color.grain} min={0} max={1} onBegin={begin} onChange={(grain) => drag(patch({ grain }))} />
      {color.lut ? (
        <View style={styles.lut}>
          <View style={{ flex: 1 }}>
            <Text variant="label" numberOfLines={1}>
              {color.lut.name}
            </Text>
            <Text variant="small" tone="faint">
              LUT importada
            </Text>
          </View>
          <IconButton icon="close" size={18} label="Quitar la LUT" onPress={() => set(patch({ lut: null }))} />
        </View>
      ) : (
        <Button label="Importar una LUT (.cube)" icon="file" kind="secondary" onPress={importLut} />
      )}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {isColorChanged(color) ? <Button label="Quitar todo el color" kind="plain" onPress={() => set({ color: DEFAULT_COLOR })} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lut: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.raised, borderRadius: radius.s, paddingLeft: space.m, height: 56 },
});
