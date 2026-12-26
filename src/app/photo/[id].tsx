import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { resolveUri } from '@/data/mediaStore';
import { usePhotos } from '@/data/photos';
import { photoStudio } from '@/engine/photo';
import type { FirstStep } from '@/features/photo/first';
import { PhotoStudio } from '@/features/photo/PhotoStudio';
import { landed } from '@/ui/nav';
import { NotFound } from '@/ui/NotFound';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';

export default function PhotoScreen() {
  const { id, first } = useLocalSearchParams<{ id: string; first?: FirstStep }>();
  const doc = usePhotos((s) => s.photos[id]);
  const [uri, setUri] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const ref = doc?.ref;
  useEffect(() => {
    // Mientras la foto viaja se ve su miniatura; abrir la grande a la vez la frenaría.
    if (ref) void Promise.all([resolveUri(ref), landed()]).then(([found]) => (found ? setUri(found) : setLost(true)));
  }, [ref]);
  if (!doc) return <NotFound what="Esta foto" />;
  if (!photoStudio.available || lost) {
    return (
      <Screen title={doc.name}>
        <Notice kind={lost ? 'error' : 'info'}>{lost ? 'El archivo de esta foto ya no está en el dispositivo.' : 'El estudio de fotos necesita acceso a la tarjeta gráfica, y aquí no lo hay.'}</Notice>
      </Screen>
    );
  }
  return <PhotoStudio key={doc.id} doc={doc} uri={uri} first={first} />;
}
