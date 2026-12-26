import type { Tone } from '@/core/photo/types';
import { signed, Slider } from '@/ui/Slider';

import type { EditActions } from '../usePhotoEdit';

/** Diafragmas, como los cuenta una cámara. */
export const stops = (v: number) => {
  const n = (v * 3).toFixed(1).replace('.', ',');
  return v === 0 ? '0' : v > 0 ? `+${n}` : n.replace('-', '−');
};

/** Barra de un ajuste general de la foto. */
export function Tune({ id, label, actions: { edit, begin, drag } }: { id: keyof Tone; label: string; actions: EditActions }) {
  return (
    <Slider
      label={label}
      value={edit.tone[id]}
      min={-1}
      max={1}
      origin={0}
      format={id === 'exposure' ? stops : signed}
      onBegin={begin}
      onChange={(v) => drag((e) => ({ ...e, tone: { ...e.tone, [id]: v } }))}
    />
  );
}
