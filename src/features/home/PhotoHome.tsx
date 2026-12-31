import { useRef, type ReactNode } from 'react';
import { View } from 'react-native';

import { useRecentPhotos } from '@/data/photos';
import { PhotoTile } from '@/features/photo/PhotoTile';
import { useDrop } from '@/ui/drop';
import { router } from '@/ui/nav';
import { Notice } from '@/ui/Notice';
import { space } from '@/ui/theme';
import { columnsIn, useRoom, useWide } from '@/ui/wide';

import { Options } from './Options';
import { WIDE } from './layout';
import { PHOTO_PAGES, PHOTO_STEPS, type PhotoPage } from './pages';
import { Wipe } from './Pictures';
import { More, Shelf } from './Shelf';
import { Stage } from './Stage';
import { useStartPhotos } from './useStartPhotos';
import { WideStage } from './WideStage';

/** `top` va sobre los nombres, solo en un ordenador. */
export function PhotoHome({ top }: { top?: ReactNode }) {
  const photos = useRecentPhotos();
  const { start, busy, error } = useStartPhotos();
  const wide = useWide();
  const room = useRoom(WIDE, true);
  const tile = wide ? columnsIn(room, 130, space.m) : { count: 12, cell: 112 };
  const page = useRef<PhotoPage>(PHOTO_PAGES[0]);
  const how = (p: PhotoPage) => (p.look ? { look: p.look } : ({ step: 'auto' } as const));
  useDrop(busy ? null : (files) => void start({ ...how(page.current), files }), 'Suelta aquí tus fotos');
  const stage = {
    pages: PHOTO_PAGES,
    action: 'Elegir fotos',
    busy,
    picture: (p: PhotoPage, size: { width: number; height: number; active: boolean }) => <Wipe id={p.id} {...size} />,
    onGo: (p: PhotoPage) => void start(how(p)),
  };
  return (
    <>
      <View style={{ gap: space.l }}>
        {wide ? (
          <WideStage
            {...stage}
            top={top}
            drop="o arrástralas hasta aquí"
            onPage={(p) => {
              page.current = p;
            }}
          />
        ) : (
          <Stage {...stage} />
        )}
        {error ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <Notice kind="error">{error}</Notice>
          </View>
        ) : null}
      </View>

      {photos.length > 0 ? (
        <Shelf title="Tus fotos" aside={<More label="Ver todas las fotos" text="Ver todas" onPress={() => router.push('/photos')} />}>
          {photos.slice(0, tile.count).map((p) => (
            <PhotoTile key={p.id} doc={p} width={tile.cell} height={Math.round(tile.cell * 1.27)} onPress={() => router.push(`/photo/${p.id}`)} />
          ))}
        </Shelf>
      ) : null}

      <Shelf title="¿Qué quieres hacer?" flat>
        <Options disabled={!!busy} items={PHOTO_STEPS.map((s) => ({ ...s, onPress: () => void start({ step: s.id }) }))} />
      </Shelf>
    </>
  );
}
