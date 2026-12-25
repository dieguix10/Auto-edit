import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { clamp, clipOffsets, totalDuration, trimEdge, trimRoom, type Edge } from '@/core/timeline';
import type { Clip, MediaItem } from '@/core/types';
import { tick } from '@/ui/haptics';

/** Distancia al cabezal a la que un borde se queda pegado a él. */
const SNAP = 7;
/** Lo que se tiene que mover el dedo para que deje de ser un toque. */
const SLOP = 3;
/** Franja junto al lateral de la pantalla en la que la tira avanza sola. */
const NEAR = 34;
/** Píxeles por segundo que avanza por cada píxel que se entra en esa franja. */
const PUSH = 11;
/** Milisegundos entre avisos al editor: mover la tira es barato; buscar el fotograma, no. */
const PAUSE = 60;

export interface Trim {
  clip: Clip;
  edge: Edge;
  /** No queda más original por ese lado. */
  limit: boolean;
}

interface Drag extends Trim {
  from: Clip;
  item: MediaItem;
  room: { least: number; most: number };
  scroll: number;
  /** Del cabezal al borde al empezar, en píxeles. */
  gap: number;
  startX: number;
  x: number;
  /** Lo que ha avanzado la tira sola. */
  extra: number;
  shift: number;
  keep: number;
  moved: boolean;
  /** Solo se pega al cabezal si antes se ha alejado: si no, costaría arrancar desde él. */
  armed: boolean;
  stuck: boolean;
  before: number;
  unsent: boolean;
  sent: number;
  frame: number;
}

interface View {
  /** El clip tal como queda bajo el dedo, por delante de lo que ya se ha guardado. */
  clip: Clip | null;
  shift: number;
  /** Segundos que duraba el montaje al empezar: la tira no encoge por debajo hasta soltar. */
  keep: number;
  ease: boolean;
}
const REST: View = { clip: null, shift: 0, keep: 0, ease: true };

interface Options {
  clips: Clip[];
  media: MediaItem[];
  selected: string | null;
  scale: number;
  width: number;
  /** Desplazamiento actual de la tira, en píxeles. */
  at: { current: number };
  place: (x: number) => void;
  onStart: (id: string) => void;
  onTrim: (trim: Trim) => void;
  /** Al soltar, el segundo que ha quedado bajo el cabezal. */
  onEnd: (time: number) => void;
  /** Se ha tocado un borde sin moverlo. */
  onTap: (pageX: number) => void;
}

/**
 * Recortar arrastrando los bordes de un clip. Mientras dura el gesto solo se mueve lo que se
 * arrastra; la tira se recoloca al soltar, sin saltos.
 */
export function useTrimDrag(options: Options) {
  const left = (useWindowDimensions().width - options.width) / 2;
  const live = useRef({ ...options, left });
  useEffect(() => {
    live.current = { ...options, left };
  });
  const calm = useReducedMotion();
  const drag = useRef<Drag | null>(null);
  const goal = useRef<number | null>(null);
  const [view, setView] = useState(REST);

  useLayoutEffect(() => {
    if (goal.current != null) live.current.place(goal.current);
    goal.current = null;
    if (view.clip || view.ease || view.shift === 0) return;
    const frame = requestAnimationFrame(() => setView(REST));
    return () => cancelAnimationFrame(frame);
  }, [view]);
  useEffect(() => () => cancelAnimationFrame(drag.current?.frame ?? 0), []);

  /** Lleva la tira a un punto deslizándola. */
  const glide = useCallback((to: number, from = live.current.at.current) => {
    goal.current = to;
    if (calm) return setView({ ...REST });
    setView({ ...REST, shift: to - from, ease: false });
  }, [calm]);

  const update = (d: Drag, now: number) => {
    const { scale, width, left: edgeOfStrip } = live.current;
    const { room } = d;
    const dx = d.x - d.startX;
    const finger = d.x - edgeOfStrip;
    const push = finger < NEAR ? finger - NEAR : Math.max(0, finger - (width - NEAR));
    const step = push * PUSH * Math.min(0.05, (now - d.before) / 1000);
    d.before = now;
    if (push > 0 && dx > 0) d.extra = Math.min(d.extra + step, Math.max(d.extra, room.most - dx));
    if (push < 0 && dx < 0) d.extra = Math.max(d.extra + step, Math.min(d.extra, room.least - dx));

    const distance = Math.abs(d.gap + dx);
    if (distance > SNAP * 2) d.armed = true;
    const stuck = d.armed && distance < SNAP;
    const px = clamp(stuck ? d.extra - d.gap : dx + d.extra, room.least, room.most);
    const limit = d.edge === 'end' ? px >= room.most - 0.5 && dx > 0 : px <= room.least + 0.5 && dx < 0;
    if ((stuck && !d.stuck) || (limit && !d.limit)) tick();
    d.stuck = stuck;
    d.limit = limit;
    // El borde que no se toca se queda quieto en pantalla.
    const shift = d.edge === 'end' ? -d.extra : px - d.extra;
    const clip = trimEdge(d.from, d.item, d.edge, px / scale);
    if (clip.duration !== d.clip.duration || clip.start !== d.clip.start || shift !== d.shift) {
      d.clip = clip;
      d.shift = shift;
      setView({ clip, shift, keep: d.keep, ease: false });
      return true;
    }
    return false;
  };

  const send = (d: Drag) => live.current.onTrim({ clip: d.clip, edge: d.edge, limit: d.limit });

  const loop = (now: number) => {
    const d = drag.current;
    if (!d) return;
    d.frame = requestAnimationFrame(loop);
    if (!d.moved) {
      if (Math.abs(d.x - d.startX) < SLOP) return;
      // Se descuenta el margen para que el borde no dé un tirón al arrancar.
      Object.assign(d, { moved: true, startX: d.startX + Math.sign(d.x - d.startX) * SLOP, before: now });
      live.current.onStart(d.from.id);
      return;
    }
    if (update(d, now)) d.unsent = true;
    if (d.unsent && now - d.sent >= PAUSE) {
      d.unsent = false;
      d.sent = now;
      send(d);
    }
  };

  const begin = (edge: Edge, e: GestureResponderEvent) => {
    const { clips, media, selected, scale, at } = live.current;
    const index = clips.findIndex((c) => c.id === selected);
    const from = clips[index];
    const item = from && media.find((m) => m.id === from.mediaId);
    if (!from || !item) return;
    const { least, most } = trimRoom(from, item, edge);
    const x = e.nativeEvent.pageX;
    const place = clipOffsets(clips)[index] + (edge === 'end' ? from.duration : 0);
    drag.current = {
      from,
      clip: from,
      item,
      edge,
      room: { least: least * scale, most: most * scale },
      scroll: at.current,
      gap: place * scale - at.current,
      startX: x,
      x,
      extra: 0,
      shift: 0,
      keep: totalDuration(clips),
      moved: false,
      armed: false,
      stuck: false,
      limit: false,
      before: 0,
      unsent: false,
      sent: 0,
      frame: requestAnimationFrame(loop),
    };
  };

  const finish = () => {
    const d = drag.current;
    if (!d) return;
    cancelAnimationFrame(d.frame);
    drag.current = null;
    if (!d.moved) {
      live.current.onTap(d.x);
      return;
    }
    update(d, d.before);
    d.limit = false;
    send(d);
    const { clips, scale } = live.current;
    const total = totalDuration(clips.map((c) => (c.id === d.clip.id ? d.clip : c))) * scale;
    const x = d.scroll - d.shift;
    const to = clamp(x, 0, total);
    glide(to, x);
    live.current.onEnd(to / scale);
  };

  /** Ha llegado otro dedo antes de mover el borde: era un pellizco. */
  const cancel = () => {
    if (drag.current?.moved) return finish();
    cancelAnimationFrame(drag.current?.frame ?? 0);
    drag.current = null;
  };

  const grip = (edge: Edge) => ({
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: (e: GestureResponderEvent) => !drag.current?.moved && e.nativeEvent.touches?.length > 1,
    onResponderGrant: (e: GestureResponderEvent) => begin(edge, e),
    onResponderMove: (e: GestureResponderEvent) => {
      if (drag.current) drag.current.x = e.nativeEvent.pageX;
    },
    onResponderRelease: finish,
    onResponderTerminate: cancel,
  });

  return { ...view, grip, glide, dragging: drag };
}
