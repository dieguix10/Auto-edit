import { Image } from 'expo-image';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { aspectOf } from '@/core/output';
import { clipFades, clipOffsets, fadeOpacity, locate, totalDuration } from '@/core/timeline';
import { resolveUri } from '@/data/mediaStore';
import { color, radius } from '@/ui/theme';

import type { SlotHandle } from './slot';
import type { PlayerHandle, PlayerProps } from './types';
import { VideoSlot } from './VideoSlot';

export type { PlayerHandle } from './types';

/**
 * Reproduce el montaje sin exportarlo: encadena los originales con dos reproductores,
 * uno en pantalla y otro esperando en el punto de entrada del clip siguiente.
 */
export const MontagePlayer = forwardRef<PlayerHandle, PlayerProps>(function MontagePlayer(props, ref) {
  const { clips, media, settings, maxWidth, maxHeight } = props;
  const { format, transitions } = settings;
  const slots = [useRef<SlotHandle>(null), useRef<SlotHandle>(null)] as const;
  const [front, setFront] = useState<0 | 1>(0);
  const [index, setIndex] = useState(0);
  const [uris, setUris] = useState<Record<string, string>>({});
  const veil = useSharedValue(0);

  const mediaKey = media.map((m) => m.ref).join();
  useEffect(() => {
    let alive = true;
    void Promise.all(media.map(async (m) => [m.id, await resolveUri(m.ref)] as const)).then((pairs) => {
      if (alive) setUris(Object.fromEntries(pairs.filter((p): p is readonly [string, string] => p[1] != null)));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaKey]);

  const plan = useMemo(
    () => ({
      clips,
      offsets: clipOffsets(clips),
      fades: clipFades(clips, transitions),
      total: totalDuration(clips),
      kind: new Map(media.map((m) => [m.id, m.kind])),
    }),
    [clips, media, transitions],
  );

  // El bucle de reproducción vive fuera de React: lee siempre lo último a través de esta referencia.
  const live = useRef({ plan, uris, ...props });
  live.current = { plan, uris, ...props };
  const state = useRef({ time: 0, index: 0, front: 0 as 0 | 1, prepared: -1, playing: false, frame: 0, last: 0 });

  const isVideo = (i: number) => {
    const clip = live.current.plan.clips[i];
    return !!clip && live.current.plan.kind.get(clip.mediaId) === 'video';
  };

  const prepareNext = useCallback(() => {
    const s = state.current;
    const next = s.index + 1;
    const clip = live.current.plan.clips[next];
    const uri = clip && live.current.uris[clip.mediaId];
    if (!clip || !uri || !isVideo(next)) return;
    const back = isVideo(s.index) ? ((1 - s.front) as 0 | 1) : s.front;
    slots[back].current?.load(uri, clip.start);
    s.prepared = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enter = useCallback(
    (i: number, local: number, reload: boolean) => {
      const s = state.current;
      const clip = live.current.plan.clips[i];
      if (!clip) return;
      const wasVideo = isVideo(s.index);
      if (isVideo(i)) {
        const uri = live.current.uris[clip.mediaId];
        if (!reload && s.prepared === i) {
          const back = wasVideo ? ((1 - s.front) as 0 | 1) : s.front;
          if (back !== s.front) slots[s.front].current?.pause();
          s.front = back;
        } else if (uri) {
          slots[s.front].current?.load(uri, clip.start + local);
        }
        if (s.playing) slots[s.front].current?.play();
      } else {
        slots[s.front].current?.pause();
      }
      s.index = i;
      s.prepared = -1;
      setFront(s.front);
      setIndex(i);
      prepareNext();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prepareNext],
  );

  const paint = useCallback(() => {
    const s = state.current;
    const { plan: p } = live.current;
    const clip = p.clips[s.index];
    // En pausa se enseña la imagen limpia: para editar interesa ver el fotograma, no el fundido.
    veil.value = clip && s.playing ? 1 - fadeOpacity(s.time - p.offsets[s.index], clip.duration, p.fades[s.index]) : 0;
    live.current.onTime?.(s.time);
  }, [veil]);

  const pause = useCallback(() => {
    const s = state.current;
    cancelAnimationFrame(s.frame);
    if (!s.playing) return;
    s.playing = false;
    slots.forEach((slot) => slot.current?.pause());
    veil.value = 0;
    live.current.onPlaying?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [veil]);

  const step = useCallback(
    (now: number) => {
      const s = state.current;
      const { plan: p } = live.current;
      const clip = p.clips[s.index];
      if (!s.playing || !clip) return;
      const offset = p.offsets[s.index];
      let local: number;
      let over = false;
      if (isVideo(s.index)) {
        const slot = slots[s.front].current;
        local = Math.max(0, (slot?.time() ?? 0) - clip.start);
        over = slot?.ended() ?? false;
      } else {
        local = s.time - offset + Math.min(0.1, (now - s.last) / 1000);
      }
      s.last = now;
      if (local >= clip.duration - 0.015 || over) {
        if (s.index >= p.clips.length - 1) {
          s.time = p.total;
          paint();
          pause();
          return;
        }
        s.time = p.offsets[s.index + 1];
        enter(s.index + 1, 0, false);
      } else {
        s.time = offset + local;
      }
      paint();
      s.frame = requestAnimationFrame(step);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enter, paint, pause],
  );

  const seek = useCallback(
    (time: number) => {
      const s = state.current;
      const { plan: p } = live.current;
      const at = locate(p.clips, time);
      if (!at) return;
      s.time = Math.max(0, Math.min(p.total, time));
      // Justo antes del final para que se vea el último fotograma y no el siguiente al corte.
      enter(at.index, Math.min(at.local, p.clips[at.index].duration - 0.04), true);
      paint();
    },
    [enter, paint],
  );

  const play = useCallback(() => {
    const s = state.current;
    const { plan: p } = live.current;
    if (s.playing || p.clips.length === 0) return;
    s.playing = true;
    s.last = performance.now();
    if (s.time >= p.total - 0.05) seek(0);
    else if (isVideo(s.index)) slots[s.front].current?.play();
    live.current.onPlaying?.(true);
    s.frame = requestAnimationFrame(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seek, step]);

  useImperativeHandle(ref, () => ({ play, pause, seek }), [play, pause, seek]);

  // Al cambiar los cortes o al llegar los archivos, vuelve a colocarse donde estaba.
  useEffect(() => {
    if (Object.keys(uris).length > 0) seek(state.current.time);
  }, [plan, uris, seek]);

  useEffect(() => pause, [pause]);

  const aspect = aspectOf(format);
  const width = Math.min(maxWidth, maxHeight * aspect);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  const current = clips[Math.min(index, clips.length - 1)];
  const currentMedia = current && media.find((m) => m.id === current.mediaId);
  const showPhoto = currentMedia?.kind === 'photo';

  return (
    <View style={[styles.frame, { width, height: width / aspect }]} accessibilityLabel="Vista previa del montaje">
      {([0, 1] as const).map((i) => (
        <View key={i} style={[StyleSheet.absoluteFill, { opacity: !showPhoto && front === i ? 1 : 0 }]} pointerEvents="none">
          <VideoSlot ref={slots[i]} />
        </View>
      ))}
      {showPhoto && uris[currentMedia.id] ? (
        <Image source={{ uri: uris[currentMedia.id] }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, styles.veil, veilStyle]} pointerEvents="none" />
    </View>
  );
});

const styles = StyleSheet.create({
  frame: { backgroundColor: color.surface, borderRadius: radius.s, overflow: 'hidden', alignSelf: 'center' },
  veil: { backgroundColor: '#000' },
});
