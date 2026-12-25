import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DEFAULT_COLOR, isColorChanged, KEEP_HUES, LOOK_ORDER, LOOKS, parseCube } from '@/core/color';
import { LOG_LUT_ORDER, LOG_LUTS, logMedia } from '@/core/log';
import { isOpenLut, OPEN_LUT_ORDER, OPEN_LUTS, openCredit } from '@/core/openLuts';
import type { ColorSettings, MediaItem } from '@/core/types';
import { importFile } from '@/data/mediaStore';
import { openFile } from '@/data/openFile';
import { loadOpenLut } from '@/data/openLuts';
import { engine } from '@/engine/engine';
import { errorMessage } from '@/engine/types';
import { Button, IconButton } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Notice } from '@/ui/Notice';
import { Segmented } from '@/ui/Segmented';
import { signed, Slider } from '@/ui/Slider';
import { Swatches } from '@/ui/Swatches';
import { Text } from '@/ui/Text';
import { color as palette, radius, space } from '@/ui/theme';

import { SampleStrip } from './SampleStrip';
import type { PanelProps } from './types';
import { useSamples, type Still, type Variants } from './useSamples';

const LOOK_VARIANTS: Variants = LOOK_ORDER.map((look) => [look, { color: { look } }]);
const LOG_VARIANTS: Variants = [['none', {}], ...LOG_LUT_ORDER.map((id): Variants[number] => [id, { color: { log: { id, amount: 1 } } }])];
const OPEN_VARIANTS: Variants = OPEN_LUT_ORDER.map((id) => [id, { color: { log: { id, amount: 1 } } }]);

type LogId = NonNullable<ColorSettings['log']>['id'];

const FINE: { key: 'exposure' | 'contrast' | 'shadows' | 'highlights' | 'saturation' | 'warmth'; label: string }[] = [
  { key: 'exposure', label: 'Exposición' },
  { key: 'contrast', label: 'Contraste' },
  { key: 'shadows', label: 'Sombras' },
  { key: 'highlights', label: 'Luces' },
  { key: 'saturation', label: 'Saturación' },
  { key: 'warmth', label: 'Temperatura' },
];

export function ColorPanel({ settings, set, drag, begin, sample, media }: PanelProps & { sample: Still; media: MediaItem[] }) {
  const { color } = settings;
  const [side, setSide] = useState<'look' | 'log'>(color.log ? 'log' : 'look');
  const [error, setError] = useState<string | null>(null);
  const inLog = logMedia(media);
  const videos = media.filter((m) => m.kind === 'video');
  const footage = sample.media?.kind === 'video' ? sample.media : videos[0];
  const own = color.log?.own;
  const logVariants = useMemo((): Variants => (own ? [['own', { color: { log: { id: 'own', amount: 1, own } } }], ...LOG_VARIANTS] : LOG_VARIANTS), [own]);
  const samples = useSamples(side === 'look' ? sample.media : undefined, sample.time, LOOK_VARIANTS, sample.log);
  const logSamples = useSamples(side === 'log' ? footage : undefined, footage === sample.media ? sample.time : (footage?.duration ?? 0) / 2, logVariants);
  const openSamples = useSamples(side === 'log' ? footage : undefined, footage === sample.media ? sample.time : (footage?.duration ?? 0) / 2, OPEN_VARIANTS);
  const [offline, setOffline] = useState(false);
  const patch = (p: Partial<ColorSettings>) => ({ color: { ...color, ...p } });
  const log = color.log;
  const openId = log && isOpenLut(log.id) ? log.id : null;
  // Las que ya traen un color propio sustituyen al aspecto: juntos no se parecerían a la muestra.
  const chooseLog = (id: LogId | 'none') =>
    set(patch(id === 'none' ? { log: null } : { log: { ...log, id, amount: log?.amount ?? 1 }, ...(id === 'natural' ? null : { look: 'natural' }) }));

  useEffect(() => {
    if (side !== 'log') return;
    let alive = true;
    loadOpenLut('aces').then(
      () => alive && setOffline(false),
      () => alive && setOffline(true),
    );
    return () => {
      alive = false;
    };
  }, [side, openId]);

  const importLut = async (forLog: boolean) => {
    setError(null);
    const picked = await openFile();
    if (!picked) return;
    try {
      parseCube(await picked.file.text());
      const { ref } = await importFile({ uri: '', name: picked.name, file: picked.file });
      const own = { ref, name: picked.name.replace(/\.cube$/i, '') };
      set(patch(forLog ? { log: { id: 'own', amount: 1, own }, look: 'natural' } : { lut: own, amount: 1 }));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (!engine.canColor) return <Notice>Este navegador no da acceso a la tarjeta gráfica, y el color la necesita. El resto de la app funciona igual.</Notice>;
  return (
    <View style={{ gap: space.l }}>
      {videos.length > 0 ? (
        <Segmented
          label="Tipo de color"
          value={side}
          onChange={setSide}
          options={[
            { value: 'look', label: 'Aspectos' },
            { value: 'log', label: 'LUT Apple Log' },
          ]}
        />
      ) : null}
      {side === 'log' ? (
        <>
          <Field label="De AutoCut">
            <SampleStrip<LogId | 'none'>
              label="LUT de Apple Log de AutoCut"
              value={log?.id ?? 'none'}
              samples={logSamples}
              onChange={chooseLog}
              options={[{ value: 'none', name: 'Ninguna' }, ...(own ? [{ value: 'own' as const, name: own.name }] : []), ...LOG_LUT_ORDER.map((value) => ({ value, name: LOG_LUTS[value].name }))]}
            />
          </Field>
          {offline ? (
            <Notice>No se han podido descargar las LUT de la comunidad. Comprueba la conexión y vuelve a abrir esta pestaña.</Notice>
          ) : (
            <Field
              label="De la comunidad"
              note={openId ? `${OPEN_LUTS[openId].about} ${openCredit(openId)}` : 'Gratuitas y con licencia libre. Toca una para ver quién la ha hecho.'}
            >
              <SampleStrip<LogId | 'none'>
                label="LUT de Apple Log de la comunidad"
                value={log?.id ?? 'none'}
                samples={openSamples}
                onChange={chooseLog}
                options={OPEN_LUT_ORDER.map((value) => ({ value, name: OPEN_LUTS[value].name }))}
              />
            </Field>
          )}
          {color.log && color.log.id !== 'natural' ? (
            <Slider
              label="Fuerza de la LUT"
              value={color.log.amount}
              min={0}
              max={1}
              origin={1}
              onBegin={begin}
              onChange={(amount) => color.log && drag(patch({ log: { ...color.log, amount } }))}
            />
          ) : null}
          <Text variant="small" tone="faint">
            {!color.log
              ? 'Solo para vídeos grabados en Apple Log, los que se ven grises y apagados. A un vídeo normal lo estropean.'
              : inLog.size < videos.length
                ? `Se aplica a ${inLog.size} de ${videos.length} vídeos. En el editor, la pestaña Clip permite cambiarlo.`
                : 'Se aplica directamente sobre la imagen Log y la deja en color normal (Rec. 709). Exposición y Temperatura actúan antes, donde todavía se conservan las luces y las sombras.'}
          </Text>
          <Button label={own ? 'Cambiar mi LUT de Log (.cube)' : 'Importar mi LUT de Log (.cube)'} icon="file" kind="secondary" onPress={() => void importLut(true)} />
        </>
      ) : (
        <>
          <SampleStrip
            label="Aspecto"
            value={color.look}
            samples={samples}
            onChange={(look) => set(patch({ look, ...(color.look === 'natural' && !color.lut ? { amount: 1 } : null) }))}
            options={LOOK_ORDER.map((value) => ({ value, name: LOOKS[value].name }))}
          />
          {color.look !== 'natural' || color.lut ? (
            <Slider label="Intensidad" value={color.amount} min={0} max={1} origin={1} onBegin={begin} onChange={(amount) => drag(patch({ amount }))} />
          ) : null}
        </>
      )}
      <Slider label="Igualar la luz y el tono entre tomas" value={color.match} min={0} max={1} origin={0.5} onBegin={begin} onChange={(match) => drag(patch({ match }))} />
      <Field label="Dejar un solo color" note={color.keep == null ? undefined : 'El resto queda en blanco y negro.'}>
        <Swatches label="Dejar un solo color" none="Todos los colores" options={KEEP_HUES.map((k) => ({ value: k.hue, name: k.name, color: k.color }))} value={color.keep} onChange={(keep) => set(patch({ keep }))} />
      </Field>
      {FINE.map(({ key, label }) => (
        <Slider key={key} label={label} value={color[key]} min={-1} max={1} origin={0} format={signed} onBegin={begin} onChange={(v) => drag(patch({ [key]: v }))} />
      ))}
      <Slider label="Nitidez" value={color.detail} min={0} max={1} onBegin={begin} onChange={(detail) => drag(patch({ detail }))} />
      <Slider label="Viñeta" value={color.vignette} min={0} max={1} onBegin={begin} onChange={(vignette) => drag(patch({ vignette }))} />
      <Slider label="Grano" value={color.grain} min={0} max={1} onBegin={begin} onChange={(grain) => drag(patch({ grain }))} />
      {side === 'log' ? null : color.lut ? (
        <View style={styles.lut}>
          <View style={{ flex: 1 }}>
            <Text variant="label" numberOfLines={1}>
              {color.lut.name}
            </Text>
            <Text variant="small" tone="faint">
              LUT importada, sobre la imagen ya normal
            </Text>
          </View>
          <IconButton icon="close" size={18} label="Quitar la LUT" onPress={() => set(patch({ lut: null }))} />
        </View>
      ) : (
        <View style={{ gap: space.s }}>
          <Button label="Importar una LUT (.cube)" icon="file" kind="secondary" onPress={() => void importLut(false)} />
          <Text variant="small" tone="faint">
            Para LUT hechas para vídeo normal (Rec. 709). Las que son para Apple Log se importan en la pestaña «LUT Apple Log».
          </Text>
        </View>
      )}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {isColorChanged(color) ? <Button label="Quitar todo el color" kind="plain" onPress={() => set({ color: { ...DEFAULT_COLOR, log: null } })} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lut: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.raised, borderRadius: radius.s, paddingLeft: space.m, height: 56 },
});
