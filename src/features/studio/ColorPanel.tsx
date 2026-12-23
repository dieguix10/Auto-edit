import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { DEFAULT_COLOR, isColorChanged, LOOK_ORDER, LOOKS, parseCube } from '@/core/color';
import type { ColorSettings, MediaItem } from '@/core/types';
import { importFile } from '@/data/mediaStore';
import { openFile } from '@/data/openFile';
import { engine } from '@/engine/engine';
import { errorMessage } from '@/engine/types';
import { Button, IconButton } from '@/ui/Button';
import { tick } from '@/ui/haptics';
import { Notice } from '@/ui/Notice';
import { signed, Slider } from '@/ui/Slider';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color as palette, radius, space } from '@/ui/theme';

import type { PanelProps } from './types';
import { useLookSamples } from './useLookSamples';

const FINE: { key: 'exposure' | 'contrast' | 'saturation' | 'warmth'; label: string }[] = [
  { key: 'exposure', label: 'Exposición' },
  { key: 'contrast', label: 'Contraste' },
  { key: 'saturation', label: 'Saturación' },
  { key: 'warmth', label: 'Temperatura' },
];

export function ColorPanel({ settings, set, drag, begin, sample }: PanelProps & { sample: { media: MediaItem | undefined; time: number } }) {
  const { color } = settings;
  const [error, setError] = useState<string | null>(null);
  const samples = useLookSamples(sample.media, sample.time);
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s }} accessibilityRole="radiogroup" accessibilityLabel="Aspecto">
        {LOOK_ORDER.map((id) => {
          const active = color.look === id;
          return (
            <Tap
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={LOOKS[id].name}
              onPress={() => {
                tick();
                set(patch({ look: id, ...(color.look === 'natural' && !color.lut ? { amount: 1 } : null) }));
              }}
              style={{ gap: 6, alignItems: 'center' }}
            >
              <View style={[styles.look, active && { borderColor: palette.beam }]}>
                {samples ? <Image source={{ uri: samples[id] }} style={styles.sample} contentFit="cover" /> : null}
              </View>
              <Text variant="small" tone={active ? 'text' : 'faint'}>
                {LOOKS[id].name}
              </Text>
            </Tap>
          );
        })}
      </ScrollView>
      {color.look !== 'natural' || color.lut ? (
        <Slider label="Intensidad" value={color.amount} min={0} max={1} origin={1} onBegin={begin} onChange={(amount) => drag(patch({ amount }))} />
      ) : null}
      {FINE.map(({ key, label }) => (
        <Slider key={key} label={label} value={color[key]} min={-1} max={1} origin={0} format={signed} onBegin={begin} onChange={(v) => drag(patch({ [key]: v }))} />
      ))}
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
  look: { width: 66, height: 84, borderRadius: radius.s + 2, borderWidth: 2, borderColor: 'transparent', backgroundColor: palette.raised, padding: 2 },
  sample: { flex: 1, borderRadius: radius.s - 2 },
  lut: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.raised, borderRadius: radius.s, paddingLeft: space.m, height: 56 },
});
