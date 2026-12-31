import { useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { bytes, clock, shortDate } from '@/core/format';
import { resolveUri, saveLabel, saveToDevice } from '@/data/mediaStore';
import type { SaveResult } from '@/data/saveResult';
import { useProject, useProjects } from '@/data/projects';
import { errorMessage } from '@/engine/types';
import { Backdrop } from '@/ui/Backdrop';
import { Button, IconButton } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { success } from '@/ui/haptics';
import { router } from '@/ui/nav';
import { NotFound } from '@/ui/NotFound';
import { Notice } from '@/ui/Notice';
import { ASIDE, goBack, Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { color, radius, space } from '@/ui/theme';
import { useRoom, useWide } from '@/ui/wide';

const MOST = 1240;

export default function Exported() {
  const { projectId, exportId, warning } = useLocalSearchParams<{ projectId: string; exportId: string; warning?: string }>();
  const project = useProject(projectId);
  const record = project?.exports.find((e) => e.id === exportId);
  const removeExport = useProjects((s) => s.removeExport);
  const [uri, setUri] = useState<string | null>(null);
  const [saved, setSaved] = useState<SaveResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const wide = useWide();
  const room = useRoom(MOST);

  const ref = record?.ref;
  useEffect(() => {
    if (!ref) return;
    void resolveUri(ref).then((found) => (found ? setUri(found) : setError('El archivo exportado ya no está en el dispositivo.')));
  }, [ref]);

  if (!project || !record) return <NotFound what="Este vídeo" />;

  const [inner, tall] = wide ? [room - ASIDE, Math.min(720, windowHeight - 130)] : [room, windowHeight * 0.52];
  const width = Math.min(inner, (tall * record.width) / record.height);

  const save = async () => {
    setError(null);
    try {
      const result = await saveToDevice(record.ref, `${project.name}.mp4`);
      setSaved(result);
      if (result !== 'cancelled') success();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Screen
      title={project.name}
      most={MOST}
      side={<View style={[styles.frame, { width, height: (width * record.height) / record.width }]}>{uri ? <Playback uri={uri} /> : null}</View>}
      backdrop={<Backdrop media={{ ref: record.ref, kind: 'video' }} time={record.duration / 3} />}
      action={<IconButton icon="trash" size={18} label="Eliminar este vídeo" onPress={() => setConfirming(true)} />}
      footer={
        <View style={styles.actions}>
          <Button label="Editar" kind="secondary" style={styles.half} onPress={() => router.navigate(`/project/${project.id}/editor`)} />
          <Button label={saveLabel} icon="download" style={styles.main} disabled={!uri} onPress={save} />
        </View>
      }
    >
      <View style={{ gap: 4 }}>
        <Text variant="title">{clock(record.duration)}</Text>
        <Text tone="dim">
          {record.width} × {record.height} · {bytes(record.size)} · {shortDate(record.createdAt)}
        </Text>
      </View>
      {error ? <Notice kind="error">{error}</Notice> : null}
      {warning ? <Notice>{warning}</Notice> : null}
      {saved === 'photos' ? <Notice>Guardado en Fotos.</Notice> : null}
      {saved === 'download' ? <Notice>Mira las descargas de tu navegador.</Notice> : null}
      <ConfirmSheet
        visible={confirming}
        title="¿Eliminar este vídeo?"
        message="Se borrará la copia que guarda AutoCut. El proyecto y lo que ya hayas guardado fuera no cambian."
        action="Eliminar vídeo"
        onConfirm={() => {
          goBack();
          void removeExport(project.id, record.id);
        }}
        onClose={() => setConfirming(false)}
      />
    </Screen>
  );
}

function Playback({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  // En web, un <video> absoluto no se estira solo: necesita ancho y alto.
  return <VideoView player={player} style={styles.video} contentFit="contain" nativeControls />;
}

const styles = StyleSheet.create({
  frame: { alignSelf: 'center', borderRadius: radius.m, overflow: 'hidden', backgroundColor: color.surface },
  video: { width: '100%', height: '100%' },
  actions: { flexDirection: 'row', gap: space.m },
  half: { flex: 1 },
  main: { flex: 2 },
});
