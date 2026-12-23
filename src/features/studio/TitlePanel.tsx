import { StyleSheet, TextInput, View } from 'react-native';

import { seconds } from '@/core/format';
import type { TitleSettings } from '@/core/types';
import { Segmented } from '@/ui/Segmented';
import { Slider } from '@/ui/Slider';
import { color, font, radius, space } from '@/ui/theme';

import type { PanelProps } from './types';

const EMPTY: TitleSettings = { text: '', style: 'cinema', place: 'center', seconds: 3 };

export function TitlePanel({ settings, set, drag, begin }: PanelProps) {
  const title = settings.title ?? EMPTY;
  const written = title.text.trim().length > 0;
  return (
    <View style={{ gap: space.l }}>
      <TextInput
        value={title.text}
        onFocus={begin}
        onChangeText={(text) => drag({ title: text ? { ...title, text } : null })}
        placeholder="Título al empezar"
        placeholderTextColor={color.faint}
        accessibilityLabel="Título del vídeo"
        maxLength={80}
        multiline
        style={styles.input}
      />
      {written ? (
        <>
          <Segmented
            label="Estilo del título"
            value={title.style}
            onChange={(style) => set({ title: { ...title, style } })}
            options={[
              { value: 'cinema', label: 'Cine' },
              { value: 'clean', label: 'Limpio' },
              { value: 'bold', label: 'Impacto' },
            ]}
          />
          <Segmented
            label="Posición del título"
            value={title.place}
            onChange={(place) => set({ title: { ...title, place } })}
            options={[
              { value: 'top', label: 'Arriba' },
              { value: 'center', label: 'Centro' },
              { value: 'bottom', label: 'Abajo' },
            ]}
          />
          <Slider label="Tiempo en pantalla" value={title.seconds} min={1} max={10} step={0.5} origin={3} format={seconds} onBegin={begin} onChange={(s) => drag({ title: { ...title, seconds: s } })} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 50, borderRadius: radius.m, backgroundColor: color.raised, paddingHorizontal: space.l, paddingVertical: 14, color: color.text, fontFamily: font.regular, fontSize: 16 },
});
