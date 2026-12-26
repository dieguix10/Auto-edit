import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { LOOK_ORDER, LOOKS, parseCube } from '@/core/color';
import { OPEN_LUTS } from '@/core/openLuts';
import { NO_EDIT, isEdited, pasteEdit, portable, sameLook } from '@/core/photo/edit';
import { FILM_ORDER } from '@/core/photo/film';
import type { PhotoEdit, PhotoLook } from '@/core/photo/types';
import { importFile } from '@/data/mediaStore';
import { openFile } from '@/data/openFile';
import { usePhotos } from '@/data/photos';
import type { PhotoLab } from '@/engine/photoTypes';
import { errorMessage } from '@/engine/types';
import { SampleStrip } from '@/features/studio/SampleStrip';
import { Button } from '@/ui/Button';
import { Notice } from '@/ui/Notice';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { Slider } from '@/ui/Slider';
import { Text } from '@/ui/Text';
import { color, font, radius, space } from '@/ui/theme';

import type { EditActions } from '../usePhotoEdit';

type Group = 'look' | 'film' | 'own';

const keyOf = (look: PhotoLook) => `${look.kind}:${look.kind === 'own' ? look.ref : look.id}`;
const LOOK_LIST: PhotoLook[] = LOOK_ORDER.map((id) => ({ kind: 'look', id }));
const FILM_LIST: PhotoLook[] = FILM_ORDER.map((id) => ({ kind: 'film', id }));
const NONE = LOOK_LIST[0];

/** Muestras de unos cuantos filtros sobre la propia foto. Se piden de pocas en pocas para no trabar la pantalla. */
function usePhotoSamples(lab: PhotoLab, list: [string, PhotoEdit][]): Record<string, string> {
  const [samples, setSamples] = useState<Record<string, string>>({});
  useEffect(() => {
    let left = list;
    let tries = 0;
    let timer = 0;
    const next = () => {
      const made = lab.samples(left.slice(0, 4));
      if (Object.keys(made).length > 0) setSamples((s) => ({ ...s, ...made }));
      const waiting = left.slice(0, 4).filter(([key]) => !made[key]);
      left = [...left.slice(4), ...waiting];
      // Las películas esperan a que se descargue su archivo.
      if (left.length > 0 && tries++ < 60) timer = window.setTimeout(next, waiting.length === left.length ? 250 : 16);
    };
    timer = window.setTimeout(next, 16);
    return () => clearTimeout(timer);
  }, [lab, list]);
  return samples;
}

export function LookPanel({ actions: { edit, begin, drag, set }, lab }: { actions: EditActions; lab: PhotoLab }) {
  const filters = usePhotos((s) => s.filters);
  const [group, setGroup] = useState<Group>(edit.look.kind);
  const [naming, setNaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Las muestras parten de la foto como estaba al abrir la pestaña: no cambian mientras se prueba.
  const [ground] = useState(edit);
  const own = edit.look.kind === 'own' ? edit.look : null;
  const list = useMemo(
    (): [string, PhotoEdit][] =>
      group === 'own'
        ? [...(own ? [[keyOf(own), { ...ground, look: own, lookAmount: 1 }] as [string, PhotoEdit]] : []), ...filters.map((f): [string, PhotoEdit] => [f.id, pasteEdit(ground, f.edit)])]
        : (group === 'look' ? LOOK_LIST : [NONE, ...FILM_LIST]).map((look) => [keyOf(look), { ...ground, look, lookAmount: 1 }]),
    [group, ground, filters, own],
  );
  const samples = usePhotoSamples(lab, list);
  const choose = (look: PhotoLook) => set((e) => (sameLook(e.look, look) ? e : { ...e, look, lookAmount: 1 }));

  const importLut = async () => {
    setError(null);
    const picked = await openFile();
    if (!picked) return;
    try {
      parseCube(await picked.file.text());
      const { ref } = await importFile({ uri: '', name: picked.name, file: picked.file });
      choose({ kind: 'own', ref, name: picked.name.replace(/\.cube$/i, '') });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const film = edit.look.kind === 'film' ? OPEN_LUTS[edit.look.id] : null;
  const used = filters.find((f) => same(portable(f.edit), portable(edit)))?.id;
  return (
    <>
      <Segmented<Group>
        label="Tipo de filtro"
        value={group}
        onChange={setGroup}
        options={[
          { value: 'look', label: 'Aspectos' },
          { value: 'film', label: 'Película' },
          { value: 'own', label: 'Míos' },
        ]}
      />
      {group !== 'own' ? (
        <SampleStrip
          label={group === 'look' ? 'Aspectos' : 'Película'}
          value={keyOf(edit.look)}
          samples={samples}
          onChange={(key) => choose((group === 'look' ? LOOK_LIST : [NONE, ...FILM_LIST]).find((l) => keyOf(l) === key)!)}
          options={(group === 'look' ? LOOK_LIST : [NONE, ...FILM_LIST]).map((l) => ({ value: keyOf(l), name: l.kind === 'film' ? OPEN_LUTS[l.id].name : l.kind === 'look' ? (l.id === 'natural' && group === 'film' ? 'Ninguna' : LOOKS[l.id].name) : l.name }))}
        />
      ) : filters.length > 0 || own ? (
        <SampleStrip
          label="Mis estilos"
          value={own ? keyOf(own) : (used ?? '')}
          samples={samples}
          onChange={(key) => {
            const filter = filters.find((f) => f.id === key);
            if (filter) set((e) => pasteEdit(e, filter.edit));
          }}
          options={[...(own ? [{ value: keyOf(own), name: own.name }] : []), ...filters.map((f) => ({ value: f.id, name: f.name }))]}
        />
      ) : (
        <Text variant="small" tone="faint">
          Cuando una foto te guste, guarda aquí sus ajustes y ponlos en las demás de un toque.
        </Text>
      )}
      {keyOf(edit.look) !== keyOf(NONE) ? <Slider label="Fuerza" value={edit.lookAmount} min={0} max={1} origin={1} onBegin={begin} onChange={(lookAmount) => drag((e) => ({ ...e, lookAmount }))} /> : null}
      {film && group === 'film' ? (
        <Text variant="small" tone="faint">
          {film.about} De spektrafilm (Andrea Volpato) y Stillwell (gwongsam), con licencia CC BY-SA 4.0 y adaptada por AutoCut.
        </Text>
      ) : null}
      {group === 'own' ? (
        <View style={{ gap: space.s }}>
          <View style={styles.pair}>
            <Button label="Guardar este estilo" icon="plus" kind="secondary" style={styles.half} disabled={!isEdited(portable(edit))} onPress={() => setNaming('')} />
            <Button label="Importar LUT" icon="file" kind="secondary" style={styles.half} onPress={() => void importLut()} />
          </View>
          {used ? <Button label="Eliminar este estilo" kind="plain" onPress={() => usePhotos.getState().removeFilter(used)} /> : null}
        </View>
      ) : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {naming != null ? <NameSheet value={naming} onChange={setNaming} onClose={() => setNaming(null)} onSave={(name) => usePhotos.getState().saveFilter(name, edit)} /> : null}
    </>
  );
}

const same = (a: PhotoEdit, b: PhotoEdit) => a !== NO_EDIT && JSON.stringify(a) === JSON.stringify(b);

function NameSheet({ value, onChange, onClose, onSave }: { value: string; onChange: (v: string) => void; onClose: () => void; onSave: (name: string) => void }) {
  const save = () => {
    onSave(value.trim() || 'Mi estilo');
    onClose();
  };
  return (
    <Sheet visible onClose={onClose}>
      <Text variant="title">Guardar este estilo</Text>
      <Text variant="small" tone="dim">
        Guarda la luz, el color y los efectos. El recorte, las selecciones y los retoques se quedan en esta foto.
      </Text>
      <TextInput value={value} onChangeText={onChange} onSubmitEditing={save} placeholder="Mi estilo" placeholderTextColor={color.faint} accessibilityLabel="Nombre del estilo" maxLength={24} returnKeyType="done" style={styles.input} />
      <Button label="Guardar" onPress={save} />
      <Button label="Cancelar" kind="plain" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.s },
  half: { flex: 1, paddingHorizontal: space.s },
  input: { height: 52, borderRadius: radius.m, backgroundColor: color.raised, paddingHorizontal: space.l, color: color.text, fontFamily: font.medium, fontSize: 17, marginVertical: space.s },
});
