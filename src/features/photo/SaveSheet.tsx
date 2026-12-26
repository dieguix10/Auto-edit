import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { bytes } from '@/core/format';
import { croppedSize } from '@/core/photo/geometry';
import { saveLabel } from '@/data/mediaStore';
import type { PhotoDoc } from '@/data/photos';
import { saveFiles } from '@/data/saveFile';
import type { PhotoLab } from '@/engine/photoTypes';
import { errorMessage } from '@/engine/types';
import { Button } from '@/ui/Button';
import { success } from '@/ui/haptics';
import { Notice } from '@/ui/Notice';
import { Progress } from '@/ui/Progress';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { space } from '@/ui/theme';

import { fileName, renderPhoto, saveOptions, type PhotoOutput, type PhotoSize } from './render';

const DEFAULT: PhotoOutput = { size: 'full', format: 'jpeg' };

/**
 * Guarda una o varias fotos. Se revelan en cuanto se abre la hoja: el iPhone solo deja abrir su menú de guardar
 * justo después de un toque, así que el botón tiene que encontrarlas ya hechas.
 */
export function SaveSheet({ docs, lab, onClose }: { docs: PhotoDoc[]; lab?: PhotoLab | null; onClose: () => void }) {
  const [output, setOutput] = useState(DEFAULT);
  const [made, setMade] = useState<{ blob: Blob; name: string }[] | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const files: { blob: Blob; name: string }[] = [];
      for (const [i, doc] of docs.entries()) {
        if (!alive) return;
        const step = (f: number) => alive && setProgress((i + f) / docs.length);
        step(0);
        const blob = lab ? await lab.save(doc.edit, saveOptions(output, doc.takenAt, step)) : await renderPhoto(doc, output);
        // Dos fotos con el mismo nombre se pisarían al descargarlas.
        const name = fileName(doc, output.format);
        files.push({ blob, name: files.some((f) => f.name === name) ? name.replace(/\.(\w+)$/, ` ${i + 1}.$1`) : name });
      }
      if (alive) setMade(files);
    })().catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [docs, lab, output]);

  const change = (part: Partial<PhotoOutput>) => {
    setMade(null);
    setError(null);
    setSaved(null);
    setProgress(0);
    setOutput((o) => ({ ...o, ...part }));
  };
  const save = async () => {
    if (!made) return;
    try {
      const result = await saveFiles(made);
      if (result === 'cancelled') return;
      success();
      setSaved(result === 'download' ? 'Mira las descargas de tu navegador.' : 'Hecho.');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const one = docs.length === 1 ? docs[0] : null;
  const natural = one && croppedSize(one, one.edit.crop);
  const scale = natural && output.size !== 'full' ? Math.min(1, Number(output.size) / Math.max(natural.width, natural.height)) : 1;
  const weight = made?.reduce((sum, f) => sum + f.blob.size, 0);
  return (
    <Sheet visible onClose={onClose}>
      <View style={styles.head}>
        <Text variant="title">{one ? 'Guardar foto' : `Guardar ${docs.length} fotos`}</Text>
        <Text variant="time" tone="dim">
          {[natural && `${Math.round(natural.width * scale)} × ${Math.round(natural.height * scale)}`, weight && bytes(weight)].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Segmented<PhotoSize>
        label="Tamaño"
        value={output.size}
        onChange={(size) => change({ size })}
        options={[
          { value: 'full', label: 'Original' },
          { value: '2048', label: '2048 px' },
          { value: '1080', label: '1080 px' },
        ]}
      />
      <Segmented
        label="Formato"
        value={output.format}
        onChange={(format) => change({ format })}
        options={[
          { value: 'jpeg', label: 'JPEG' },
          { value: 'png', label: 'PNG, sin pérdida' },
        ]}
      />
      <View style={styles.state}>
        {error ? <Notice kind="error">{error}</Notice> : saved ? <Notice>{saved}</Notice> : !made ? <Progress value={progress} label="Revelando" /> : null}
      </View>
      <Button label={made ? saveLabel : error ? 'No se puede guardar' : 'Revelando…'} icon={made ? 'download' : undefined} busy={!made && !error} disabled={!made} onPress={() => void save()} />
      <Button label="Cerrar" kind="plain" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingBottom: space.s },
  state: { minHeight: 14, justifyContent: 'center', paddingVertical: space.xs },
});
