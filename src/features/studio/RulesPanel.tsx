import type { ReactNode } from 'react';
import { View } from 'react-native';

import { seconds } from '@/core/format';
import { effectiveStyle } from '@/core/planner';
import { STYLES } from '@/core/styles';
import { engine } from '@/engine/engine';
import { Chips } from '@/ui/Chips';
import { Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
import { space } from '@/ui/theme';

import type { PanelProps } from './types';

/** Qué busca AutoCut en las tomas. */
export function SearchPanel({ settings, set }: PanelProps) {
  return (
    <View style={{ gap: space.l }}>
      <Field label="Protagonista">
        <Chips
          label="Protagonista"
          value={settings.subject}
          onChange={(subject) => set({ subject })}
          options={[
            { value: 'any', label: 'Cualquiera' },
            { value: 'vehicle', label: 'Coches y motos' },
            { value: 'person', label: 'Personas' },
            { value: 'animal', label: 'Animales' },
          ]}
        />
      </Field>
      <Field label="Prefiere">
        <Chips
          label="Qué tramos prefiere"
          value={settings.priority}
          onChange={(priority) => set({ priority })}
          options={[
            { value: 'style', label: 'Según el estilo' },
            { value: 'action', label: 'Acción' },
            { value: 'detail', label: 'Detalle' },
            { value: 'calm', label: 'Calma' },
          ]}
        />
      </Field>
      <View style={{ gap: space.xs }}>
        <Toggle label="Evitar planos repetidos" detail="Descarta encuadres que se parecen" value={settings.variety} onChange={(variety) => set({ variety })} />
        <Toggle label="Evitar temblores" detail="Baja la nota de los tramos movidos" value={settings.steady} onChange={(steady) => set({ steady })} />
        {engine.canCompose ? (
          <>
            <Toggle
              label="Encuadrar al protagonista"
              detail="Lo mantiene dentro al cambiar de formato"
              value={settings.reframe === 'smart'}
              onChange={(on) => set({ reframe: on ? 'smart' : 'center' })}
            />
            <Toggle label="Movimiento en las fotos" detail="Un acercamiento lento" value={settings.photoMotion} onChange={(photoMotion) => set({ photoMotion })} />
          </>
        ) : null}
      </View>
    </View>
  );
}

/** Cada cuánto corta y en qué orden. */
export function RhythmPanel({ settings, set, drag, begin }: PanelProps) {
  const base = STYLES[settings.style].shotLength;
  const cuts = base != null && settings.targetDuration != null;
  const length = effectiveStyle(settings).shotLength;
  return (
    <View style={{ gap: space.l }}>
      {cuts ? (
        <Slider
          label="Ritmo de corte"
          value={settings.pace}
          min={0.5}
          max={2.5}
          step={0.05}
          origin={1}
          format={() => `${seconds(length as number)} por plano`}
          onBegin={begin}
          onChange={(pace) => drag({ pace })}
        />
      ) : (
        <>
          <Toggle label="Quitar las pausas" detail="Corta donde nadie habla" value={settings.silences} onChange={(silences) => set({ silences })} />
          {settings.silences ? (
            <Slider
              label="Pausa mínima que se quita"
              value={settings.silenceGap}
              min={0.3}
              max={3}
              step={0.1}
              origin={0.8}
              format={seconds}
              onBegin={begin}
              onChange={(silenceGap) => drag({ silenceGap })}
            />
          ) : null}
        </>
      )}
      <Field label="Orden">
        <Chips
          label="Orden de los planos"
          value={settings.order}
          onChange={(order) => set({ order })}
          options={[
            { value: 'date', label: 'Por fecha' },
            { value: 'import', label: 'Como los elegí' },
            { value: 'mixed', label: 'Alternando tomas' },
            { value: 'best', label: 'Lo mejor primero' },
          ]}
        />
      </Field>
    </View>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.s }}>
      <Text variant="small" tone="dim">
        {label}
      </Text>
      {children}
    </View>
  );
}
