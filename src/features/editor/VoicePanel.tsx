import { StyleSheet, View } from 'react-native';

import { clock, seconds } from '@/core/format';
import type { EditSettings, VoiceTake } from '@/core/types';
import { Button, IconButton } from '@/ui/Button';
import { Notice } from '@/ui/Notice';
import { Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

import type { Voiceover } from './useVoiceover';

interface Props {
  settings: EditSettings;
  time: number;
  voiceover: Voiceover;
  set: (patch: Partial<EditSettings>) => void;
  drag: (patch: Partial<EditSettings>) => void;
  begin: () => void;
  onSeek: (time: number) => void;
}

/** Narración grabada con el micrófono. */
export function VoicePanel({ settings, time, voiceover, set, drag, begin, onSeek }: Props) {
  const { voice } = settings;
  const { state, elapsed, level, error } = voiceover;
  const patch = (id: string, p: Partial<VoiceTake>) => ({ voice: voice.map((v) => (v.id === id ? { ...v, ...p } : v)) });
  if (!voiceover.available) return <Notice title="No disponible aquí">Este navegador no deja grabar con el micrófono. En el iPhone, abre AutoCut desde Safari.</Notice>;
  return (
    <View style={{ gap: space.l }}>
      {state === 'recording' ? (
        <>
          <View style={styles.live}>
            <View style={styles.dot} />
            <Text variant="heading">Grabando</Text>
            <View style={styles.meter}>
              <View style={[styles.level, { width: `${Math.round(level * 100)}%` }]} />
            </View>
            <Text variant="time">{seconds(elapsed)}</Text>
          </View>
          <Button label="Parar" icon="stop" onPress={voiceover.stop} />
        </>
      ) : (
        <>
          <View style={{ gap: space.xs }}>
            <Text variant="heading">Pon tu voz encima</Text>
            <Text variant="small" tone="dim">
              Empieza en {clock(time)}, donde está el cabezal. Verás el vídeo en silencio mientras hablas; después, la música bajará sola.
            </Text>
          </View>
          {error ? <Notice kind="error">{error}</Notice> : null}
          <Button label={state === 'saving' ? 'Guardando' : state === 'opening' ? 'Abriendo el micrófono' : 'Grabar'} icon="mic" disabled={state !== 'idle'} onPress={voiceover.start} />
        </>
      )}
      {voice.map((take, i) => (
        <View key={take.id} style={styles.take}>
          <View style={styles.row}>
            <Text variant="label" style={{ flex: 1 }}>
              Toma {i + 1} · {clock(take.start)}, {seconds(take.duration)}
            </Text>
            <IconButton icon="play" size={16} filled label={`Ir a la toma ${i + 1}`} style={styles.small} onPress={() => onSeek(take.start)} />
            <IconButton icon="trash" size={16} label={`Eliminar la toma ${i + 1}`} style={styles.small} onPress={() => set({ voice: voice.filter((v) => v.id !== take.id) })} />
          </View>
          <Slider label="Volumen" value={take.volume} min={0} max={2} step={0.05} origin={1} onBegin={begin} onChange={(volume) => drag(patch(take.id, { volume }))} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  live: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: color.danger },
  meter: { flex: 1, height: 4, borderRadius: 2, backgroundColor: color.pressed, overflow: 'hidden' },
  level: { height: 4, borderRadius: 2, backgroundColor: color.beam },
  take: { backgroundColor: color.surface, borderRadius: radius.m, padding: space.m, paddingTop: space.s, gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center' },
  small: { width: 38, height: 38 },
});
