import { forwardRef, memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View, type GestureResponderEvent, type ScrollViewInstance, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { clock, seconds } from '@/core/format';
import { clamp, clipOffsets, totalDuration, type Edge } from '@/core/timeline';
import type { Clip, MediaItem } from '@/core/types';
import { tick } from '@/ui/haptics';
import { MediaThumb } from '@/ui/MediaThumb';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, space } from '@/ui/theme';

import { filmTiles, rulerStep } from './film';
import { CELL, landing, Reorder, type Lift } from './Reorder';
import { useTouchGuard } from './useTouchGuard';
import { useTrimDrag, type Trim } from './useTrimDrag';

export type { Trim } from './useTrimDrag';

/** Píxeles por segundo. Se cambia pellizcando. */
export const SCALE = { start: 56, min: 14, max: 220 } as const;
const RULER = 18;
const FILM = 62;
const BAR = 16;
/** Lo que se puede tocar por fuera de la barra blanca: un dedo es más ancho que ella. */
const REACH = 16;
const LANE = 5;

/** Lo que suena o se ve además de los clips, en una línea fina debajo de ellos. */
export interface Track {
  id: 'layers' | 'voice' | 'music';
  spans: { from: number; to: number }[];
}
const TINT: Record<Track['id'], string> = { layers: color.text, voice: color.beam, music: color.faint };

export interface TimelineHandle {
  /** Coloca el cabezal sin avisar de vuelta. */
  follow: (time: number) => void;
  /** Lo mismo, deslizando la tira. */
  glide: (time: number) => void;
}

interface Props {
  clips: Clip[];
  media: MediaItem[];
  tracks: Track[];
  width: number;
  selected: string | null;
  scale: number;
  onScale: (scale: number) => void;
  /** Con el segundo del montaje que se ha tocado. */
  onSelect: (id: string, time: number) => void;
  /** El usuario ha movido la tira. */
  onScrub: (time: number) => void;
  /** Sin esto la tira solo se mira: no se recorta ni se reordena. */
  edit?: {
    onTrimStart: (id: string) => void;
    onTrim: (trim: Trim) => void;
    onTrimEnd: (time: number) => void;
    onMove: (id: string, by: number) => void;
  };
}

/** Cabezal fijo en el centro; lo que se mueve es la película. Los clips se recortan arrastrando sus bordes. */
export const Timeline = forwardRef<TimelineHandle, Props>(function Timeline(props, ref) {
  const { media, tracks, width, selected, scale, onScale, onSelect, onScrub, edit } = props;
  const scroll = useRef<ScrollViewInstance>(null);
  const at = useRef(0);
  const time = useRef(0);
  const origin = (useWindowDimensions().width - width) / 2;
  /** Solo existe lo que está cerca de la pantalla. */
  const [page, setPage] = useState(0);
  const [lift, setLift] = useState<Lift | null>(null);
  const pinch = useRef<{ spread: number; scale: number } | null>(null);
  /** Hay un gesto propio en marcha: la tira no se desplaza ni avisa. */
  const held = useRef(false);

  const place = (x: number) => {
    at.current = x;
    time.current = x / scale;
    scroll.current?.scrollTo({ x, animated: false });
    look(x);
  };
  const look = (x: number) => setPage(Math.round(x / (width / 2)));

  const locateTap = (pageX: number) => {
    const t = (pageX - origin - width / 2 + at.current) / scale;
    const list = props.clips;
    const starts = clipOffsets(list);
    const index = starts.findIndex((from, i) => t >= from && t < from + list[i].duration);
    if (index >= 0) onSelect(list[index].id, t);
  };

  const trim = useTrimDrag({
    clips: props.clips,
    media,
    selected,
    scale,
    width,
    at,
    place,
    onStart: (id) => edit?.onTrimStart(id),
    onTrim: (change) => {
      look(at.current - trim.shift);
      edit?.onTrim(change);
    },
    onEnd: (t) => edit?.onTrimEnd(t),
    onTap: locateTap,
  });

  useImperativeHandle(ref, () => ({ follow: (t) => place(t * scale), glide: (t) => trim.glide(t * scale) }));

  // Al cambiar el zoom, el cabezal sigue en el mismo segundo.
  const zoomed = useRef(scale);
  useLayoutEffect(() => {
    if (zoomed.current === scale) return;
    zoomed.current = scale;
    place(time.current * scale);
  });

  useTouchGuard(scroll, held, (factor) => onScale(clamp(scale * factor, SCALE.min, SCALE.max)));

  const clips = trim.clip ? props.clips.map((c) => (c.id === trim.clip!.id ? trim.clip! : c)) : props.clips;
  const offsets = clipOffsets(clips);
  const total = totalDuration(clips);
  const near = { from: (page - 2.5) * (width / 2), to: (page + 2.5) * (width / 2) };
  const lanes = tracks.filter((t) => t.spans.length > 0);

  // --- mover un clip ---

  const live = useRef(lift);
  const raise = (index: number, pageX: number) => {
    const x = pageX - origin;
    held.current = true;
    tick();
    change({ id: props.clips[index].id, index, x, from: x, base: x - (index + 0.5) * CELL });
  };
  const change = (next: Lift | null) => {
    live.current = next;
    setLift(next);
  };
  const drop = () => {
    const l = live.current;
    if (!l) return;
    held.current = false;
    change(null);
    const by = landing(l, props.clips.length) - l.index;
    if (by !== 0) edit?.onMove(l.id, by);
  };
  const carry = (pageX: number) => {
    const l = live.current;
    if (!l) return;
    const next = { ...l, x: pageX - origin };
    if (landing(next, props.clips.length) !== landing(l, props.clips.length)) tick();
    change(next);
  };
  const lifted = lift != null;
  const count = props.clips.length;
  useEffect(() => {
    if (!lifted) return;
    // Con el dedo junto a un lateral, las casillas avanzan solas.
    let frame = requestAnimationFrame(function step() {
      frame = requestAnimationFrame(step);
      const l = live.current;
      if (!l) return;
      // Solo si se ha llevado hacia ese lado: levantarlo allí no basta.
      const moved = l.x - l.from;
      const edge = l.x < 40 && moved < -8 && l.base < 0 ? 5 : l.x > width - 40 && moved > 8 && l.base + count * CELL > width ? -5 : 0;
      if (edge) {
        live.current = { ...l, base: l.base + edge };
        setLift(live.current);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [lifted, count, width]);

  // --- pellizcar ---

  const spreadOf = (e: GestureResponderEvent) => {
    const [a, b] = e.nativeEvent.touches ?? [];
    return a && b ? Math.max(20, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)) : null;
  };
  const wants = (e: GestureResponderEvent) => live.current != null || (!trim.dragging.current?.moved && spreadOf(e) != null);
  const release = () => {
    if (pinch.current) held.current = false;
    pinch.current = null;
    drop();
  };

  return (
    <View
      style={[styles.root, { height: RULER + FILM + 14 + Math.max(1, lanes.length) * LANE }]}
      onStartShouldSetResponderCapture={wants}
      onMoveShouldSetResponderCapture={wants}
      onResponderTerminationRequest={() => false}
      onResponderMove={(e) => {
        if (live.current) return carry(e.nativeEvent.pageX);
        const spread = spreadOf(e);
        if (spread == null) return;
        if (!pinch.current) {
          held.current = true;
          pinch.current = { spread, scale };
        }
        onScale(clamp((pinch.current.scale * spread) / pinch.current.spread, SCALE.min, SCALE.max));
      }}
      onResponderRelease={release}
      onResponderTerminate={release}
      onTouchEnd={drop}
      onTouchCancel={drop}
    >
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        decelerationRate="fast"
        style={sideways}
        contentContainerStyle={{ width: width + Math.max(total, trim.keep) * scale }}
        onScroll={(e) => {
          const { x } = e.nativeEvent.contentOffset;
          // Los desplazamientos propios vuelven como evento; solo interesan los del dedo.
          if (held.current || trim.dragging.current?.moved || Math.abs(x - at.current) < 1.5) return;
          at.current = x;
          time.current = Math.max(0, x / scale);
          look(x);
          onScrub(time.current);
        }}
      >
        <Animated.View style={[strip, { marginLeft: width / 2, width: total * scale, transform: [{ translateX: trim.shift }], transitionDuration: trim.ease ? 200 : 0 }]}>
          <Ruler scale={scale} from={near.from / scale} to={Math.floor(Math.min(near.to / scale, total))} />
          {clips.map((clip, i) => {
            const from = offsets[i] * scale;
            const length = clip.duration * scale;
            if (from > near.to || from + length < near.from) return null;
            const item = media.find((m) => m.id === clip.mediaId);
            // La barra del clip elegido monta sobre el principio del siguiente.
            const covered = edit && i > 0 && clips[i - 1].id === selected ? BAR : 0;
            return (
              <Tap
                key={clip.id}
                accessibilityLabel={`Clip ${i + 1} de ${clips.length}, ${seconds(clip.duration)}`}
                accessibilityState={{ selected: clip.id === selected }}
                delayLongPress={320}
                onLongPress={edit && count > 1 ? (e) => raise(i, e.nativeEvent.pageX) : undefined}
                onPress={(e) => {
                  const x = (e.nativeEvent.pageX - origin - width / 2 + at.current) / scale;
                  onSelect(clip.id, Number.isFinite(x) ? clamp(x, offsets[i], offsets[i] + clip.duration - 0.05) : offsets[i]);
                }}
                style={[styles.clip, { left: from + 1, width: Math.max(2, length - 2) }]}
              >
                <Film clip={clip} item={item} scale={scale} from={Math.max(0, near.from - from)} to={Math.min(near.to - from, length)} />
                {length > 52 + covered ? (
                  <View style={[styles.badge, { left: 5 + covered }]} pointerEvents="none">
                    <Text variant="time" style={styles.badgeText}>
                      {seconds(clip.duration)}
                    </Text>
                  </View>
                ) : null}
              </Tap>
            );
          })}
          {clips.map((clip, i) => {
            if (clip.id !== selected) return null;
            const from = offsets[i] * scale;
            const length = clip.duration * scale;
            const limit = trim.dragging.current?.limit ? trim.dragging.current.edge : null;
            // En un clip muy corto, la zona de dentro se reparte entre los dos bordes.
            const inside = Math.min(12, length / 3);
            return (
              <View key="frame" pointerEvents="box-none" style={[styles.frame, { left: from, width: length }]}>
                <View pointerEvents="none" style={[styles.outline, edit ? null : styles.closed]} />
                {edit
                  ? (['start', 'end'] as const).map((edge) => (
                      <Grip key={edge} edge={edge} limit={limit === edge} inside={inside} {...trim.grip(edge)} />
                    ))
                  : null}
              </View>
            );
          })}
          {lanes.flatMap((lane, row) =>
            lane.spans.map(({ from, to }, i) => (
              <View
                key={`${lane.id}${i}`}
                pointerEvents="none"
                style={[styles.lane, { left: from * scale + 1, top: RULER + FILM + 8 + row * LANE, width: Math.max(3, (to - from) * scale - 2), backgroundColor: TINT[lane.id] }]}
              />
            )),
          )}
        </Animated.View>
      </ScrollView>
      <View style={[styles.head, { left: width / 2 - 2 }]} pointerEvents="none">
        <View style={styles.needle} />
      </View>
      {lift ? <Reorder lift={lift} clips={props.clips} media={media} width={width} /> : null}
    </View>
  );
});

const Film = memo(function Film({ clip, item, scale, from, to }: { clip: Clip; item: MediaItem | undefined; scale: number; from: number; to: number }) {
  const { origin, tiles } = filmTiles(clip, item?.kind === 'photo', scale, from, to);
  const last = Math.max(0, (item?.duration ?? 0) - 0.1);
  return (
    <View style={[styles.film, { transform: [{ translateX: -origin }] }]} pointerEvents="none">
      {tiles.map((t) => (
        <Frame key={t.key} item={item} time={Math.min(t.time, last)} left={t.left} width={t.width} />
      ))}
    </View>
  );
});

/** Aparte para que recortar mueva la película entera sin volver a pintar cada fotograma. */
const Frame = memo(function Frame({ item, time, left, width }: { item: MediaItem | undefined; time: number; left: number; width: number }) {
  return <MediaThumb quiet media={item} time={time} style={[styles.tile, { left, width: width + 0.5 }]} />;
});

const Ruler = memo(function Ruler({ scale, from, to }: { scale: number; from: number; to: number }) {
  const step = rulerStep(scale);
  const marks: number[] = [];
  for (let t = Math.max(0, Math.floor(from / step)) * step; t <= to; t += step) marks.push(t);
  return (
    <View style={styles.ruler} pointerEvents="none">
      {marks.map((t) => (
        <View key={t}>
          <Text variant="time" tone="faint" style={[styles.mark, { left: t * scale - 20 }]}>
            {clock(t)}
          </Text>
          <View style={[styles.dot, { left: (t + step / 2) * scale }]} />
        </View>
      ))}
    </View>
  );
});

interface GripProps extends ReturnType<ReturnType<typeof useTrimDrag>['grip']> {
  edge: Edge;
  limit: boolean;
  inside: number;
}

/** Barra blanca de un extremo. La zona que se toca es bastante mayor que lo que se ve. */
function Grip({ edge, limit, inside, ...responder }: GripProps) {
  const outer = edge === 'start' ? 'left' : 'right';
  return (
    <View {...responder} {...grippable} accessibilityLabel={edge === 'start' ? 'Borde inicial del clip' : 'Borde final del clip'} style={[styles.grip, still, { [outer]: -BAR - REACH, width: BAR + REACH + inside }]}>
      <View style={[styles.bar, edge === 'start' ? styles.barStart : styles.barEnd, limit ? { backgroundColor: color.beam } : null]}>
        <View style={styles.notch} />
      </View>
    </View>
  );
}

/** En web: la tira solo se desplaza de lado y los bordes no se la llevan con ellos. */
const sideways = { touchAction: 'pan-x', userSelect: 'none', overscrollBehaviorX: 'contain' } as unknown as ViewStyle;
const still = { touchAction: 'none', userSelect: 'none', cursor: 'ew-resize' } as unknown as ViewStyle;
const grippable = { dataSet: { grip: 'true' } } as object;

const strip = { height: '100%', transitionProperty: 'transform', transitionTimingFunction: 'ease-out' } as const;

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  ruler: { height: RULER },
  mark: { position: 'absolute', width: 40, textAlign: 'center', fontSize: 10, lineHeight: 14 },
  dot: { position: 'absolute', top: 6, width: 2, height: 2, borderRadius: 1, backgroundColor: color.faint },
  clip: { position: 'absolute', top: RULER, height: FILM, borderRadius: 6, overflow: 'hidden', backgroundColor: color.raised },
  film: StyleSheet.absoluteFill,
  tile: { position: 'absolute', top: 0, height: FILM },
  frame: { position: 'absolute', top: RULER, height: FILM },
  outline: { ...StyleSheet.absoluteFill, borderColor: color.text, borderTopWidth: 2.5, borderBottomWidth: 2.5 },
  closed: { borderLeftWidth: 2.5, borderRightWidth: 2.5, borderRadius: 6 },
  grip: { position: 'absolute', top: -8, bottom: -10 },
  bar: { position: 'absolute', top: 8, bottom: 10, width: BAR, alignItems: 'center', justifyContent: 'center', backgroundColor: color.text },
  barStart: { left: REACH, borderTopLeftRadius: 7, borderBottomLeftRadius: 7 },
  barEnd: { right: REACH, borderTopRightRadius: 7, borderBottomRightRadius: 7 },
  notch: { width: 2.5, height: 18, borderRadius: 2, backgroundColor: color.onLight, opacity: 0.55 },
  badge: { position: 'absolute', bottom: 5, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 4, paddingHorizontal: space.xs },
  badgeText: { fontSize: 10, lineHeight: 15 },
  lane: { position: 'absolute', height: 2.5, borderRadius: 2 },
  head: { position: 'absolute', top: RULER - 6, bottom: 2, width: 4, paddingHorizontal: 1, borderRadius: 2, backgroundColor: 'rgba(0,0,0,0.45)' },
  needle: { flex: 1, borderRadius: 1, backgroundColor: color.text },
});
