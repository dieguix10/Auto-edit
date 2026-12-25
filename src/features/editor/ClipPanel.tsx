import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { fpsOf, SMOOTH, visibleFps } from '@/core/cadence';
import { CLIP_EFFECT_ORDER, CLIP_EFFECTS, RAMP_ORDER, RAMPS, SOUND_ORDER, SOUNDS } from '@/core/effects';
import { seconds } from '@/core/format';
import { visibleShare } from '@/core/framing';
import { aspectOf } from '@/core/output';
import { alternateWindow } from '@/core/planner';
import { SLOWEST } from '@/core/ramp';
import { explain } from '@/core/story';
import { TRANSITION_ORDER, TRANSITIONS } from '@/core/styles';
import { patchClip, setSpeed, sourceSpan, speedOf } from '@/core/timeline';
import type { Clip, ClipEffect, EditSettings, Framing, MediaItem, Ramp, SfxId, TransitionKind } from '@/core/types';
import { playSfx } from '@/data/soundTest';
import { Button } from '@/ui/Button';
import { Chips } from '@/ui/Chips';
import { Field } from '@/ui/Field';
import { Segmented } from '@/ui/Segmented';
import { Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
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
const NONE = 'default';

type Motion = 'none' | 'in' | 'out';

interface Props {
  clip: Clip;
  clips: Clip[];
  media: MediaItem;
  settings: EditSettings;
  history: ReturnType<typeof useTimelineHistory>;
  /** Si a este archivo se le aplica la LUT de Log. Ausente cuando no hay ninguna elegida. */
  log?: { on: boolean; onChange: (on: boolean) => void };
}

/** Ajustes del clip elegido: efecto, velocidad, encuadre, cómo entra, sonido y texto. */
export function ClipPanel({ clip, clips, media, settings, history, log }: Props) {
  const [noMore, setNoMore] = useState(false);
  const first = clips[0]?.id === clip.id;
  const framing = clip.framing ?? CENTER;
  const share = visibleShare(media.width / media.height || 1, aspectOf(settings.format));
  const zoom = Math.max(framing.zoom, framing.toZoom ?? 1);
  const motion: Motion = framing.toZoom == null ? 'none' : framing.toZoom > framing.zoom ? 'in' : 'out';

  /** Hasta dónde puede empezar el tramo sin cambiar lo que dura. */
  const latest = media.kind === 'video' ? media.duration - sourceSpan(clip) : 0;
  const slowest = speedOf(clip) === 1 && !clip.ramp ? Infinity : visibleFps(media, speedOf(clip) * (clip.ramp ? SLOWEST : 1));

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
      {clip.note ? (
        <Text variant="small" tone="dim">
          {explain(clip.note)}
        </Text>
      ) : null}
      {log ? <Toggle label="Grabado en Apple Log" detail="Le aplica la LUT. Vale para todos los planos de este vídeo." value={log.on} onChange={log.onChange} /> : null}
      <Field label="Efecto">
        <Chips<ClipEffect | typeof NONE>
          label="Efecto del clip"
          value={clip.effect ?? NONE}
          onChange={(v) => patch({ effect: v === NONE ? undefined : v })}
          options={[{ value: NONE, label: 'Ninguno' }, ...CLIP_EFFECT_ORDER.map((value) => ({ value, label: CLIP_EFFECTS[value] }))]}
        />
      </Field>
      {media.kind === 'video' ? (
        <>
          <Field label="Velocidad">
            <Segmented label="Velocidad" options={SPEEDS} value={speedOf(clip)} onChange={(speed) => history.apply((list) => setSpeed(list, clip.id, speed))} />
          </Field>
          <Field label="Cambio de velocidad">
            <Chips<Ramp | typeof NONE>
              label="Cambio de velocidad"
              value={clip.ramp ?? NONE}
              onChange={(v) => patch({ ramp: v === NONE ? undefined : v })}
              options={[{ value: NONE, label: 'Constante' }, ...RAMP_ORDER.map((value) => ({ value, label: RAMPS[value] }))]}
            />
          </Field>
          {slowest < SMOOTH - 1 ? (
            <Text variant="small" tone="dim">
              Este vídeo tiene {Math.round(fpsOf(media))} imágenes por segundo y en {clip.ramp ? 'la parte más lenta' : 'cámara lenta'} se verán unas {Math.round(slowest)}: irá a saltos. Para frenar tanto, grábalo a 60 o a 120.
            </Text>
          ) : null}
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
      <Field label="Movimiento de cámara">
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
      </Field>
      {first ? null : (
        <Field label="Transición al entrar">
          <Chips<TransitionKind | 'cut' | typeof NONE>
            label="Transición al entrar"
            value={clip.transition ?? NONE}
            onChange={(v) => patch({ transition: v === NONE ? undefined : v })}
            options={[{ value: NONE, label: 'La del montaje' }, { value: 'cut', label: 'Corte' }, ...TRANSITION_ORDER.map((value) => ({ value, label: TRANSITIONS[value].name }))]}
          />
        </Field>
      )}
      <Field label="Sonido al entrar">
        <Chips<SfxId | 'none' | 'auto'>
          label="Sonido al entrar"
          value={clip.sound ?? 'auto'}
          onChange={(v) => {
            if (v !== 'auto' && v !== 'none') playSfx(v, settings.design.level);
            patch({ sound: v === 'auto' ? undefined : v });
          }}
          options={[{ value: 'auto', label: 'Automático' }, { value: 'none', label: 'Ninguno' }, ...SOUND_ORDER.map((value) => ({ value, label: SOUNDS[value] }))]}
        />
      </Field>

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
        <View style={{ gap: space.m }}>
          {latest > 0.2 ? (
            <Slider label="Qué parte del vídeo se ve" value={Math.min(clip.start, latest)} min={0} max={latest} step={0.05} format={(v) => `desde ${seconds(v)}`} onBegin={history.checkpoint} onChange={(start) => drag({ start })} />
          ) : null}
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
