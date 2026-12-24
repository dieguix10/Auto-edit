import { forwardRef, useImperativeHandle, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { seconds } from '@/core/format';
import { clipOffsets, sourceSpan } from '@/core/timeline';
import type { Clip, MediaItem } from '@/core/types';
import { MediaThumb } from '@/ui/MediaThumb';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, space } from '@/ui/theme';

const SCALE = 46;
const HEIGHT = 60;
const TILE = 58;

/** Lo que suena o se ve además de los clips, en una línea fina debajo de ellos. */
export interface Track {
  id: 'layers' | 'voice' | 'music';
  spans: { from: number; to: number }[];
}
const TINT: Record<Track['id'], string> = { layers: color.text, voice: color.beam, music: color.faint };
const LANE = 5;

export interface TimelineHandle {
  /** Coloca el cabezal sin avisar de vuelta. */
  follow: (time: number) => void;
}

interface Props {
  clips: Clip[];
  media: MediaItem[];
  tracks: Track[];
  width: number;
  selected: string | null;
  onSelect: (id: string, time: number) => void;
  /** El usuario ha movido la tira. */
  onScrub: (time: number) => void;
}

/** Cabezal fijo en el centro; lo que se mueve es la película. */
export const Timeline = forwardRef<TimelineHandle, Props>(function Timeline({ clips, media, tracks, width, selected, onSelect, onScrub }, ref) {
  const scroll = useRef<ScrollViewInstance>(null);
  const expected = useRef(0);
  const offsets = clipOffsets(clips);
  const lanes = tracks.filter((t) => t.spans.length > 0);

  useImperativeHandle(ref, () => ({
    follow(time) {
      expected.current = time * SCALE;
      scroll.current?.scrollTo({ x: expected.current, animated: false });
    },
  }));

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        decelerationRate="fast"
        contentContainerStyle={{ paddingHorizontal: width / 2, paddingTop: 8 }}
        onScroll={(e) => {
          const x = e.nativeEvent.contentOffset.x;
          // Los desplazamientos propios vuelven como evento; solo interesan los del dedo.
          if (Math.abs(x - expected.current) < 1.5) return;
          expected.current = x;
          onScrub(Math.max(0, x / SCALE));
        }}
      >
        {clips.map((clip, i) => {
          const item = media.find((m) => m.id === clip.mediaId);
          const length = clip.duration * SCALE;
          const tiles = Math.min(8, Math.max(1, Math.ceil(length / TILE)));
          const active = clip.id === selected;
          return (
            <Tap
              key={clip.id}
              accessibilityLabel={`Clip ${i + 1} de ${clips.length}, ${seconds(clip.duration)}`}
              accessibilityState={{ selected: active }}
              onPress={(e) => {
                const x = e.nativeEvent.locationX;
                const local = Number.isFinite(x) ? Math.min(clip.duration - 0.05, Math.max(0, x / SCALE)) : 0;
                onSelect(clip.id, offsets[i] + local);
              }}
              style={{ width: length, height: HEIGHT, paddingHorizontal: 1 }}
            >
              <View style={styles.film} pointerEvents="none">
                {Array.from({ length: tiles }, (_, t) => (
                  <MediaThumb key={t} media={item} time={clip.start + ((t + 0.5) / tiles) * sourceSpan(clip)} style={styles.tile} />
                ))}
              </View>
              <View style={[styles.outline, { borderColor: active ? color.beam : 'transparent' }]} pointerEvents="none" />
              {length > 52 ? (
                <View style={styles.badge} pointerEvents="none">
                  <Text variant="time" style={styles.badgeText}>
                    {seconds(clip.duration)}
                  </Text>
                </View>
              ) : null}
            </Tap>
          );
        })}
        {lanes.flatMap((lane, row) =>
          lane.spans.map(({ from, to }, i) => (
            <View
              key={`${lane.id}${i}`}
              pointerEvents="none"
              style={{ position: 'absolute', left: width / 2 + from * SCALE + 1, top: HEIGHT + 13 + row * LANE, width: Math.max(3, (to - from) * SCALE - 2), height: 2.5, borderRadius: 2, backgroundColor: TINT[lane.id] }}
            />
          )),
        )}
      </ScrollView>
      <View style={[styles.head, { left: width / 2 - 1 }]} pointerEvents="none" />
    </View>
  );
});

const styles = StyleSheet.create({
  root: { height: HEIGHT + 30 },
  film: { flex: 1, flexDirection: 'row', borderRadius: 7, overflow: 'hidden', backgroundColor: color.raised },
  tile: { flex: 1, height: '100%' },
  outline: { position: 'absolute', top: 0, bottom: 0, left: 1, right: 1, borderWidth: 2, borderRadius: 7 },
  badge: { position: 'absolute', left: 6, bottom: 5, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 4, paddingHorizontal: space.xs },
  badgeText: { fontSize: 10, lineHeight: 15 },
  head: { position: 'absolute', top: 0, bottom: 2, width: 2, borderRadius: 1, backgroundColor: color.text },
});
