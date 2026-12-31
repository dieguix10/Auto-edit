import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { plural } from '@/core/format';
import { pasteEdit } from '@/core/photo/edit';
import { usePhotos, useRecentPhotos, type PhotoDoc } from '@/data/photos';
import { photoStudio } from '@/engine/photo';
import { PhotoTile } from '@/features/photo/PhotoTile';
import { renderCover } from '@/features/photo/render';
import { SaveSheet } from '@/features/photo/SaveSheet';
import { clearPhotoProblem, useAddPhotos } from '@/features/photo/useAddPhotos';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { router } from '@/ui/nav';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { useDrop } from '@/ui/drop';
import { space } from '@/ui/theme';
import { columnsIn, useRoom, useWide } from '@/ui/wide';

const GAP = 4;
const MOST = 1240;

/** Todas las fotos abiertas en el estudio, para editarlas de una en una o en grupo. */
export default function Photos() {
  const photos = useRecentPhotos();
  const copied = usePhotos((s) => s.copied);
  const { add, busy, error, route } = useAddPhotos();
  const wide = useWide();
  const room = useRoom(MOST, true);
  const cell = wide ? columnsIn(room, 150, GAP).cell : Math.floor((room - GAP * 2) / 3);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [saving, setSaving] = useState<PhotoDoc[] | null>(null);
  const [removing, setRemoving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const some = photos.filter((p) => chosen?.includes(p.id));

  useEffect(() => clearPhotoProblem, []);

  const open = async (files?: File[]) => {
    const next = route(await add(files));
    if (next && next !== '/photos') router.push(next);
  };
  useDrop(photoStudio.available && !busy && !chosen ? (files) => void open(files) : null, 'Suelta aquí tus fotos');
  const paste = async () => {
    if (!copied) return;
    const { setEdit, setCover } = usePhotos.getState();
    for (const p of some) setEdit(p.id, pasteEdit(p.edit, copied));
    setChosen(null);
    for (const [i, { id }] of some.entries()) {
      setNote(`Aplicando los ajustes: ${i + 1} de ${some.length}`);
      const cover = await renderCover(usePhotos.getState().photos[id]).catch(() => null);
      if (cover) await setCover(id, cover);
    }
    setNote(null);
  };

  const addButton = (
    <Button
      label={busy ? `Abriendo ${Math.min(busy.done + 1, busy.total)} de ${busy.total}…` : 'Añadir fotos'}
      icon="plus"
      busy={!!busy}
      disabled={!photoStudio.available}
      onPress={() => void open()}
      style={wide && { height: 40 }}
    />
  );

  return (
    <Screen
      place="photos"
      most={MOST}
      title={chosen ? plural(chosen.length, 'elegida', 'elegidas') : 'Tus fotos'}
      action={
        <>
          {photos.length > 0 ? (
            <Tap onPress={() => setChosen(chosen ? null : [])} hitSlop={10} style={styles.action}>
              <Text variant="label" tone="beam">
                {chosen ? 'Listo' : 'Elegir'}
              </Text>
            </Tap>
          ) : null}
          {wide && !chosen ? addButton : null}
        </>
      }
      footer={
        chosen ? (
          <View style={styles.bar}>
            <Button label="Pegar ajustes" kind="secondary" style={styles.third} disabled={!copied || some.length === 0} onPress={() => void paste()} />
            <Button label="Eliminar" kind="danger" style={styles.third} disabled={some.length === 0} onPress={() => setRemoving(true)} />
            <Button label="Guardar" style={styles.third} disabled={some.length === 0} onPress={() => setSaving(some)} />
          </View>
        ) : wide ? null : (
          addButton
        )
      }
    >
      {!photoStudio.available ? <Notice>El estudio de fotos necesita acceso a la tarjeta gráfica, y aquí no lo hay.</Notice> : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {note ? <Notice>{note}</Notice> : null}
      {chosen && !copied ? (
        <Text variant="small" tone="faint">
          Para poner los mismos ajustes a varias, abre una ya editada, toca los tres puntos y elige «Copiar ajustes».
        </Text>
      ) : null}
      <View style={styles.grid}>
        {photos.map((p) => (
          <PhotoTile
            key={p.id}
            doc={p}
            width={cell}
            selected={chosen ? chosen.includes(p.id) : undefined}
            onPress={() => (chosen ? setChosen(chosen.includes(p.id) ? chosen.filter((id) => id !== p.id) : [...chosen, p.id]) : router.push(`/photo/${p.id}`))}
          />
        ))}
      </View>
      {photos.length === 0 && !busy ? <Text tone="dim">{wide ? 'Añade una foto o arrástrala hasta aquí.' : 'Elige una foto.'} La original no se toca y nada sale de tu dispositivo.</Text> : null}
      {saving ? <SaveSheet docs={saving} onClose={() => setSaving(null)} /> : null}
      <ConfirmSheet
        visible={removing}
        title={`¿Eliminar ${plural(some.length, 'foto', 'fotos')}?`}
        message="Se borran las copias que guarda AutoCut y sus ajustes. Las originales no se tocan."
        action="Eliminar"
        onConfirm={() => {
          void usePhotos.getState().remove(some.map((p) => p.id));
          setChosen(null);
        }}
        onClose={() => setRemoving(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  action: { height: 44, justifyContent: 'center', paddingHorizontal: space.m },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  bar: { flexDirection: 'row', gap: space.s },
  third: { flex: 1, paddingHorizontal: space.s },
});
