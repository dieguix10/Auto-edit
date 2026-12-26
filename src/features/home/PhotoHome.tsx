import { router } from 'expo-router';
import { View } from 'react-native';

import { lookArt } from '@/data/art';
import { useRecentPhotos } from '@/data/photos';
import { PhotoTile } from '@/features/photo/PhotoTile';
import { Icon } from '@/ui/Icon';
import { Notice } from '@/ui/Notice';
import { space } from '@/ui/theme';

import { Options } from './Options';
import { PHOTO_PAGES, PHOTO_STEPS } from './pages';
import { Wipe } from './Pictures';
import { More, Shelf } from './Shelf';
import { Stage, type StagePage } from './Stage';
import { useStartPhotos } from './useStartPhotos';

const PAGES = PHOTO_PAGES.map((p) => ({ ...p, thumb: p.look ? lookArt(p.id)[1] : <Icon name="auto" size={18} />, isSymbol: !p.look })) satisfies StagePage[];

export function PhotoHome() {
  const photos = useRecentPhotos();
  const { start, busy, error } = useStartPhotos();
  return (
    <>
      <View style={{ gap: space.l }}>
        <Stage pages={PAGES} action="Elegir fotos" busy={busy} picture={(page, size) => <Wipe id={page.id} {...size} />} onGo={(page) => void start(page.look ? { look: page.look } : { step: 'auto' })} />
        {error ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <Notice kind="error">{error}</Notice>
          </View>
        ) : null}
      </View>

      {photos.length > 0 ? (
        <Shelf title="Tus fotos" aside={<More label="Ver todas las fotos" text="Ver todas" onPress={() => router.push('/photos')} />}>
          {photos.slice(0, 12).map((p) => (
            <PhotoTile key={p.id} doc={p} width={112} height={142} onPress={() => router.push(`/photo/${p.id}`)} />
          ))}
        </Shelf>
      ) : null}

      <Shelf title="¿Qué quieres hacer?" flat>
        <Options disabled={!!busy} items={PHOTO_STEPS.map((s) => ({ ...s, onPress: () => void start({ step: s.id }) }))} />
      </Shelf>
    </>
  );
}
