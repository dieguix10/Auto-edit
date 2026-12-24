import { StyleSheet, TextInput, View } from 'react-native';

import { INK_OPTIONS, TEXT_ANIM_ORDER, TEXT_ANIMS } from '@/core/effects';
import { seconds } from '@/core/format';
import type { TitleSettings } from '@/core/types';
import { Chips } from '@/ui/Chips';
import { Field } from '@/ui/Field';
import { Segmented } from '@/ui/Segmented';
import { Slider } from '@/ui/Slider';
import { Swatches } from '@/ui/Swatches';
import { color, font, radius, space } from '@/ui/theme';

import { FaceChips } from './FaceChips';
import type { PanelProps } from './types';

const EMPTY: TitleSettings = { text: '', style: 'clean', place: 'center', seconds: 3, anim: 'rise', color: '#FFFFFF' };

export function TitlePanel({ settings, set, drag, begin }: PanelProps) {
  const title = settings.title ?? EMPTY;
  const written = title.text.trim().length > 0;
  const patch = (p: Partial<TitleSettings>) => ({ title: { ...title, ...p } });
  return (
    <View style={{ gap: space.l }}>
      <TextInput
        value={title.text}
        onFocus={begin}
        onChangeText={(text) => drag(patch({ text }))}
        placeholder="Título al empezar"
        placeholderTextColor={color.faint}
        accessibilityLabel="Título del vídeo"
        maxLength={80}
        multiline
        style={styles.input}
      />
      <FaceChips value={title.style} onChange={(style) => set(patch({ style }))} />
      {written ? (
        <>
          <Segmented
            label="Posición del título"
            value={title.place}
            onChange={(place) => set(patch({ place }))}
            options={[
              { value: 'top', label: 'Arriba' },
              { value: 'center', label: 'Centro' },
              { value: 'bottom', label: 'Abajo' },
            ]}
          />
          <Field label="Cómo entra">
            <Chips label="Animación del título" value={title.anim ?? 'fade'} onChange={(anim) => set(patch({ anim }))} options={TEXT_ANIM_ORDER.map((value) => ({ value, label: TEXT_ANIMS[value] }))} />
          </Field>
          <Field label="Color">
            <Swatches label="Color del título" options={INK_OPTIONS} value={title.color ?? '#FFFFFF'} onChange={(ink) => set(patch({ color: ink ?? '#FFFFFF' }))} />
          </Field>
          <Slider label="Tiempo en pantalla" value={title.seconds} min={1} max={10} step={0.5} origin={3} format={seconds} onBegin={begin} onChange={(s) => drag(patch({ seconds: s }))} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 50, borderRadius: radius.m, backgroundColor: color.raised, paddingHorizontal: space.l, paddingVertical: 14, color: color.text, fontFamily: font.regular, fontSize: 16 },
});
