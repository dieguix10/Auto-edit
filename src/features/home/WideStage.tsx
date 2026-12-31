import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Appear } from '@/ui/Appear';
import { Button } from '@/ui/Button';
import { Sweep } from '@/ui/Sweep';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, font, space } from '@/ui/theme';
import { useRoom } from '@/ui/wide';

import { DRIFT, WIDE } from './layout';
import type { StagePage } from './Stage';

const GAP = 56;

interface Props<P> {
  pages: P[];
  action: string;
  busy?: string | null;
  /** Qué se puede arrastrar hasta aquí. */
  drop: string;
  /** El selector de vídeo o fotos. */
  top: ReactNode;
  picture: (page: P, size: { width: number; height: number; active: boolean }) => ReactNode;
  onPage: (page: P) => void;
  onGo: (page: P, photo: unknown) => void;
}

/** La portada en una ventana de ordenador: los nombres y el botón a un lado, y la foto grande al otro. */
export function WideStage<P extends StagePage>({ pages, action, busy, drop, top, picture, onPage, onGo }: Props<P>) {
  const window = useWindowDimensions();
  const room = useRoom(WIDE, true);
  const height = Math.round(Math.max(330, Math.min(470, window.height - 230)));
  const width = Math.round(Math.min(room * 0.46, height * 1.12));
  const [index, setIndex] = useState(0);
  const photo = useRef<ComponentRef<typeof View>>(null);
  const page = pages[index];
  return (
    <View style={styles.root}>
      <View style={styles.side}>
        <View style={{ alignSelf: 'flex-start' }}>{top}</View>
        <View style={styles.names} accessibilityRole="radiogroup" accessibilityLabel="Estilo">
          {pages.map((p, i) => (
            <Tap
              key={p.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: i === index }}
              accessibilityLabel={`${p.title}. ${p.promise}`}
              onPress={() => {
                setIndex(i);
                onPage(p);
              }}
            >
              <Text style={[styles.name, i === index && { color: color.text }]}>{p.title}</Text>
            </Tap>
          ))}
        </View>
        <Appear key={page.id} rise={5}>
          <Text tone="dim" style={{ fontSize: 17, lineHeight: 24 }}>
            {page.promise}
          </Text>
        </Appear>
        <View style={styles.go}>
          <Button label={busy ?? action} busy={!!busy} onPress={() => onGo(page, photo.current)} style={{ minWidth: 190 }} />
          <Text variant="small" tone="faint" style={{ flexShrink: 1 }}>
            {drop}
          </Text>
        </View>
      </View>
      <Pressable ref={photo} tabIndex={-1} disabled={!!busy} onPress={() => onGo(page, photo.current)} style={[styles.photo, { width, height }]}>
        <Sweep />
        <Appear key={page.id} rise={0} style={styles.picture}>
          {picture(page, { width: width + DRIFT * 2, height, active: true })}
        </Appear>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: GAP, paddingHorizontal: space.gutter },
  side: { flex: 1, gap: 26 },
  names: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 22, rowGap: 2 },
  name: { fontFamily: font.medium, fontSize: 27, lineHeight: 40, letterSpacing: -0.5, color: '#6E6E76' },
  go: { flexDirection: 'row', alignItems: 'center', gap: space.gutter },
  photo: { borderRadius: 28, overflow: 'hidden', backgroundColor: color.surface },
  picture: { position: 'absolute', left: -DRIFT, top: 0, bottom: 0 },
});
