import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { aspectOf, outputSize } from '@/core/output';
import type { Project } from '@/core/types';
import { discardTemporary } from '@/data/mediaStore';
import { saveFile } from '@/data/saveFile';
import { sources } from '@/data/sources';
import { engine } from '@/engine/engine';
import { errorMessage } from '@/engine/types';
import { composeMontage } from '@/pipeline/compose';
import { Button } from '@/ui/Button';
import { success } from '@/ui/haptics';
import { Loader } from '@/ui/Loader';
import { Notice } from '@/ui/Notice';
import { Sheet } from '@/ui/Sheet';
import { Sweep } from '@/ui/Sweep';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';

/** Un fotograma del montaje como foto: para la portada del vídeo o para compartirlo. */
export function FrameSheet({ project, time, onClose }: { project: Project; time: number | null; onClose: () => void }) {
  return (
    <Sheet visible={time != null} onClose={onClose}>
      {time != null ? <Frame project={project} time={time} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Frame({ project, time, onClose }: { project: Project; time: number; onClose: () => void }) {
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [initial] = useState({ project, time });
  const aspect = aspectOf(project.settings.format);
  const height = Math.min(340, 300 / aspect);

  useEffect(() => {
    let made: string | null = null;
    let alive = true;
    void (async () => {
      try {
        const { settings, timeline, media } = initial.project;
        const montage = await composeMontage(timeline ?? [], media, settings, sources);
        made = await engine.still!({ ...outputSize(settings.format, '1080p'), montage }, initial.time);
        if (alive) setUri(made);
        else discardTemporary(made);
      } catch (e) {
        if (alive) setError(errorMessage(e));
      }
    })();
    return () => {
      alive = false;
      if (made) discardTemporary(made);
    };
  }, [initial]);

  const save = async () => {
    if (!uri) return;
    try {
      const result = await saveFile(await (await fetch(uri)).blob(), `${project.name}.jpg`);
      if (result === 'cancelled') return;
      success();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <>
      <Text variant="title">Guardar este fotograma</Text>
      <View style={[styles.frame, { height, width: height * aspect }]}>{uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} /> : error ? null : <><Sweep times="infinite" /><Loader size={32} label="Preparando el fotograma" /></>}</View>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <Button label="Guardar foto" icon="download" disabled={!uri} onPress={save} />
      <Button label="Cancelar" kind="plain" onPress={onClose} />
    </>
  );
}

const styles = StyleSheet.create({
  frame: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderRadius: radius.m, overflow: 'hidden', backgroundColor: color.raised, marginVertical: space.m },
});
