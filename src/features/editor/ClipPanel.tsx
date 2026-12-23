import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { visibleShare } from '@/core/framing';
import { aspectOf } from '@/core/output';
import { alternateWindow } from '@/core/planner';
import { patchClip, setSpeed, speedOf } from '@/core/timeline';
import type { Clip, EditSettings, Framing, MediaItem } from '@/core/types';
import { Button } from '@/ui/Button';
import { Segmented } from '@/ui/Segmented';
import { Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { color, font, radius, space } from '@/ui/theme';

import type { useTimelineHistory } from './useTimelineHistory';

const SPEEDS = [
  { value: 0.5, label: '0,5×' },
  { value: 0.75, label: '0,75×' },
  { value: 1, label: '1×' },
  { value: 1.5, label: '1,5×' },
  { value: 2, label: '2×' },
];
const CENTER: Framing = { x: 0.5, y: 0.5, zoom: 1 };
const PUSH = 1.18;

type Motion = 'none' | 'in' | 'out';

interface Props {
  clip: Clip;
  clips: Clip[];
  media: MediaItem;
  settings: EditSettings;
  history: ReturnType<typeof useTimelineHistory>;
}

/** Ajustes del clip elegido: velocidad, volumen, encuadre y texto. */
export function ClipPanel({ clip, clips, media, settings, history }: Props) {
  const [noMore, setNoMore] = useState(false);
  const framing = clip.framing ?? CENTER;
  const share = visibleShare(media.width / media.height || 1, aspectOf(settings.format));
  const zoom = Math.max(framing.zoom, framing.toZoom ?? 1);
  const motion: Motion = framing.toZoom == null ? 'none' : framing.toZoom > framing.zoom ? 'in' : 'out';

  const patch = (p: Partial<Clip>) => history.apply((list) => patchClip(list, clip.id, p));
  const drag = (p: Partial<Clip>) => history.preview((list) => patchClip(list, clip.id, p));
  // Colocar el encuadre a mano detiene el seguimiento automático: si no, se iría de donde se puso.
  const place = (p: Partial<Framing>) => drag({ framing: { ...framing, toX: undefined, toY: undefined, ...p } });
  const setMotion = (m: Motion) => {
    const base = Math.min(framing.zoom, framing.toZoom ?? framing.zoom);
    patch({
      framing: {
        ...framing,
        zoom: m === 'out' ? base * PUSH : base,
        toZoom: m === 'none' ? undefined : m === 'in' ? base * PUSH : base,
      },
    });
  };
  const another = () => {
    const start = alternateWindow(media, clip, clips, settings);
    setNoMore(start == null);
    if (start != null) patch({ start });
  };

  return (
    <View style={{ gap: space.l }}>
      {media.kind === 'video' ? (
        <>
          <View style={{ gap: space.s }}>
            <Text variant="small" tone="dim">
              Velocidad
            </Text>
            <Segmented label="Velocidad" options={SPEEDS} value={speedOf(clip)} onChange={(speed) => history.apply((list) => setSpeed(list, clip.id, speed))} />
          </View>
          {media.hasAudio === false ? null : (
            <Slider label="Volumen del clip" value={clip.volume ?? 1} min={0} max={2} origin={1} onBegin={history.checkpoint} onChange={(volume) => drag({ volume })} />
          )}
        </>
      ) : null}

      <Slider
        label="Acercar"
        value={motion === 'none' ? framing.zoom : zoom}
        min={1}
        max={3}
        format={(v) => `${v.toFixed(2).replace('.', ',')}×`}
        onBegin={history.checkpoint}
        onChange={(v) => place(motion === 'in' ? { zoom: Math.max(1, v / PUSH), toZoom: v } : motion === 'out' ? { zoom: v, toZoom: Math.max(1, v / PUSH) } : { zoom: v })}
      />
      {share.w / zoom < 0.98 ? (
        <Slider label="Encuadre horizontal" value={framing.x} min={0} max={1} origin={0.5} onBegin={history.checkpoint} onChange={(x) => place({ x })} />
      ) : null}
      {share.h / zoom < 0.98 ? (
        <Slider label="Encuadre vertical" value={framing.y} min={0} max={1} origin={0.5} onBegin={history.checkpoint} onChange={(y) => place({ y })} />
      ) : null}
      <View style={{ gap: space.s }}>
        <Text variant="small" tone="dim">
          Movimiento de cámara
        </Text>
        <Segmented
          label="Movimiento de cámara"
          value={motion}
          onChange={setMotion}
          options={[
            { value: 'none', label: 'Ninguno' },
            { value: 'in', label: 'Acercarse' },
            { value: 'out', label: 'Alejarse' },
          ]}
        />
      </View>

      <TextInput
        value={clip.text ?? ''}
        onFocus={history.checkpoint}
        onChangeText={(text) => drag({ text: text || undefined })}
        placeholder="Texto sobre este clip"
        placeholderTextColor={color.faint}
        accessibilityLabel="Texto del clip"
        maxLength={120}
        multiline
        style={styles.input}
      />

      {media.kind === 'video' ? (
        <View style={{ gap: space.s }}>
          <Button label="Probar otro tramo de esta toma" icon="refresh" kind="secondary" onPress={another} />
          {noMore ? (
            <Text variant="small" tone="faint" style={{ textAlign: 'center' }}>
              No queda otro tramo libre en este archivo.
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 50, borderRadius: radius.m, backgroundColor: color.surface, paddingHorizontal: space.l, paddingVertical: 14, color: color.text, fontFamily: font.regular, fontSize: 16 },
});
