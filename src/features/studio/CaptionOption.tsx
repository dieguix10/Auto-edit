import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { DEFAULT_CAPTIONS } from '@/core/captions';
import { bytes } from '@/core/format';
import { engine } from '@/engine/engine';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
import { space } from '@/ui/theme';

import { CaptionStyle } from './CaptionStyle';
import type { PanelProps } from './types';

/** true si el modelo de voz ya está descargado; null mientras se mira. */
export function useVoiceReady(): boolean | null {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void engine.speech?.ready().then((r) => alive && setReady(r));
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

export const downloadNote = () => `La primera vez se descarga un modelo de voz de ${bytes(engine.speech?.bytes ?? 0)}, mejor con wifi. Después funciona sin conexión.`;

/** Subtítulos dentro de los ajustes del montaje automático. */
export function CaptionOption({ settings, set, drag, begin }: PanelProps) {
  const ready = useVoiceReady();
  const { captions } = settings;
  return (
    <View style={{ gap: space.l }}>
      <Toggle label="Escribir lo que se dice" detail="Escucha los planos elegidos y pone el texto" value={captions != null} onChange={(on) => set({ captions: on ? DEFAULT_CAPTIONS : null })} />
      {captions ? (
        <>
          {ready === false ? (
            <Text variant="small" tone="dim">
              {downloadNote()}
            </Text>
          ) : null}
          <CaptionStyle value={captions} set={(v) => set({ captions: v })} drag={(v) => drag({ captions: v })} begin={begin} />
        </>
      ) : null}
    </View>
  );
}
