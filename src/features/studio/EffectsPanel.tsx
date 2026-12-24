import { useMemo } from 'react';
import { View } from 'react-native';

import { AMOUNT_ORDER, AMOUNTS, ATMOSPHERE_ORDER, ATMOSPHERES, FRAME_ORDER, FRAMES, hasEffects, NO_EFFECTS } from '@/core/effects';
import type { AtmosphereId, EffectSettings, FrameId, MediaItem } from '@/core/types';
import { engine } from '@/engine/engine';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Notice } from '@/ui/Notice';
import { Slider } from '@/ui/Slider';
import { space } from '@/ui/theme';

import { SampleStrip } from './SampleStrip';
import type { PanelProps } from './types';
import { useSamples, type Variants } from './useSamples';

const NONE = 'none';
const VARIANTS: Variants = [
  [NONE, {}],
  ...FRAME_ORDER.map((frame): Variants[number] => [frame, { effects: { frame } }]),
  ...ATMOSPHERE_ORDER.map((atmosphere): Variants[number] => [`air-${atmosphere}`, { effects: { atmosphere, atmosphereAmount: 0.8 } }]),
];

/** Efectos de todo el vídeo: marcos, partículas y luz. */
export function EffectsPanel({ settings, set, drag, begin, sample }: PanelProps & { sample: { media: MediaItem | undefined; time: number } }) {
  const { effects, music } = settings;
  const samples = useSamples(sample.media, sample.time, VARIANTS);
  const air = useMemo(() => samples && Object.fromEntries([[NONE, samples[NONE]], ...ATMOSPHERE_ORDER.map((id) => [id, samples[`air-${id}`]])]), [samples]);
  const patch = (p: Partial<EffectSettings>) => ({ effects: { ...effects, ...p } });

  if (!engine.canColor) return <Notice>Este navegador no da acceso a la tarjeta gráfica, y los efectos la necesitan. El resto de la app funciona igual.</Notice>;
  return (
    <View style={{ gap: space.l }}>
      <Field label="Marco">
        <SampleStrip<FrameId | typeof NONE>
          label="Marco"
          value={effects.frame ?? NONE}
          samples={samples}
          onChange={(v) => set(patch({ frame: v === NONE ? null : v }))}
          options={[{ value: NONE, name: 'Ninguno' }, ...FRAME_ORDER.map((id) => ({ value: id, name: FRAMES[id] }))]}
        />
      </Field>
      <Field label="Partículas y luces">
        <SampleStrip<AtmosphereId | typeof NONE>
          label="Partículas y luces"
          value={effects.atmosphere ?? NONE}
          samples={air}
          onChange={(v) => set(patch({ atmosphere: v === NONE ? null : v }))}
          options={[{ value: NONE, name: 'Ninguna' }, ...ATMOSPHERE_ORDER.map((id) => ({ value: id, name: ATMOSPHERES[id] }))]}
        />
      </Field>
      {effects.atmosphere ? (
        <Slider label="Cantidad" value={effects.atmosphereAmount} min={0.1} max={1} origin={0.6} onBegin={begin} onChange={(atmosphereAmount) => drag(patch({ atmosphereAmount }))} />
      ) : null}
      {AMOUNT_ORDER.map((id) =>
        id === 'pulse' && !music?.bpm ? null : (
          <Slider key={id} label={`${AMOUNTS[id].name} · ${AMOUNTS[id].summary.toLowerCase()}`} value={effects[id]} min={0} max={1} onBegin={begin} onChange={(v) => drag(patch({ [id]: v }))} />
        ),
      )}
      {hasEffects(effects) ? <Button label="Quitar todos los efectos" kind="plain" onPress={() => set({ effects: NO_EFFECTS })} /> : null}
    </View>
  );
}
