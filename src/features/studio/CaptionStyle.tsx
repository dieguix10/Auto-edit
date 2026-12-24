import { View } from 'react-native';

import { CAPTION_LOOK_ORDER, CAPTION_LOOKS } from '@/core/captions';
import { INK_OPTIONS } from '@/core/effects';
import type { CaptionSettings } from '@/core/types';
import { Chips } from '@/ui/Chips';
import { Field } from '@/ui/Field';
import { Segmented } from '@/ui/Segmented';
import { Slider } from '@/ui/Slider';
import { Swatches } from '@/ui/Swatches';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
import { space } from '@/ui/theme';

/** Cómo se ven los subtítulos. */
export function CaptionStyle({ value, set, drag, begin }: { value: CaptionSettings; set: (v: CaptionSettings) => void; drag: (v: CaptionSettings) => void; begin?: () => void }) {
  return (
    <View style={{ gap: space.l }}>
      <View style={{ gap: space.s }}>
        <Chips label="Aspecto de los subtítulos" value={value.look} onChange={(look) => set({ ...value, look })} options={CAPTION_LOOK_ORDER.map((id) => ({ value: id, label: CAPTION_LOOKS[id].name }))} />
        <Text variant="small" tone="faint">
          {CAPTION_LOOKS[value.look].detail}
        </Text>
      </View>
      <Segmented
        label="Posición de los subtítulos"
        value={value.place}
        onChange={(place) => set({ ...value, place })}
        options={[
          { value: 'top', label: 'Arriba' },
          { value: 'center', label: 'Centro' },
          { value: 'bottom', label: 'Abajo' },
        ]}
      />
      <Field label={value.look === 'follow' ? 'Color de la palabra que suena' : 'Color'}>
        <Swatches label="Color de los subtítulos" options={INK_OPTIONS} value={value.color} onChange={(ink) => set({ ...value, color: ink ?? '#FFFFFF' })} />
      </Field>
      <Slider label="Tamaño" value={value.size} min={0.7} max={1.5} step={0.05} origin={1} onBegin={begin} onChange={(size) => drag({ ...value, size })} />
      <Toggle label="Todo en mayúsculas" value={value.upper} onChange={(upper) => set({ ...value, upper })} />
    </View>
  );
}
