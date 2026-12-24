import { useEffect } from 'react';
import { View } from 'react-native';

import { AMBIENCE_ORDER, AMBIENCES } from '@/core/effects';
import type { AmbienceId, SoundDesign } from '@/core/types';
import { playAmbience, playSfx, stopSoundTest } from '@/data/soundTest';
import { Chips } from '@/ui/Chips';
import { Field } from '@/ui/Field';
import { Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
import { space } from '@/ui/theme';

import type { PanelProps } from './types';

const NONE = 'none';

/** Efectos de sonido que se colocan solos y siguen a los cortes. */
export function SoundPanel({ settings, set, drag, begin, onListen }: PanelProps & { onListen?: () => void }) {
  const { design } = settings;
  useEffect(() => stopSoundTest, []);
  const patch = (p: Partial<SoundDesign>) => ({ design: { ...design, ...p } });
  const listen = (play: () => void) => {
    onListen?.();
    play();
  };
  const any = design.moves || design.hits || design.rise;
  return (
    <View style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Toggle
          label="Barridos en las transiciones"
          detail="Cada tipo de transición tiene el suyo"
          value={design.moves}
          onChange={(moves) => {
            if (moves) listen(() => playSfx('whoosh', design.level));
            set(patch({ moves }));
          }}
        />
        <Toggle
          label="Golpes"
          detail="En el título y en el momento fuerte"
          value={design.hits}
          onChange={(hits) => {
            if (hits) listen(() => playSfx('impact', design.level));
            set(patch({ hits }));
          }}
        />
        <Toggle
          label="Subida de tensión"
          detail="Crece justo antes del momento fuerte"
          value={design.rise}
          onChange={(rise) => {
            if (rise) listen(() => playSfx('riser', design.level));
            set(patch({ rise }));
          }}
        />
      </View>
      {any ? <Slider label="Volumen de los efectos" value={design.level} min={0} max={1} origin={0.7} onBegin={begin} onChange={(level) => drag(patch({ level }))} /> : null}
      <Field label="Ambiente de fondo">
        <Chips<AmbienceId | typeof NONE>
          label="Ambiente de fondo"
          value={design.ambience ?? NONE}
          onChange={(v) => {
            if (v === NONE) stopSoundTest();
            else listen(() => playAmbience(v, Math.max(0.3, design.ambienceLevel)));
            set(patch({ ambience: v === NONE ? null : v }));
          }}
          options={[{ value: NONE, label: 'Ninguno' }, ...AMBIENCE_ORDER.map((id) => ({ value: id, label: AMBIENCES[id] }))]}
        />
      </Field>
      {design.ambience ? (
        <Slider label="Volumen del ambiente" value={design.ambienceLevel} min={0} max={1} origin={0.35} onBegin={begin} onChange={(ambienceLevel) => drag(patch({ ambienceLevel }))} />
      ) : null}
      <Text variant="small" tone="faint">
        En «Clip» puedes cambiar o quitar el sonido de cada corte.
      </Text>
    </View>
  );
}
