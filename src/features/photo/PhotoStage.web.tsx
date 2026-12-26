import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

import { NO_PHOTO_EFFECTS } from '@/core/photo/edit';
import { cropMatrix, croppedSize, dragCrop, invert, project, type Grip, type Size } from '@/core/photo/geometry';
import type { Crop, Mask, Point } from '@/core/photo/types';
import { photoStudio } from '@/engine/photo';
import type { PhotoLab } from '@/engine/photoTypes';
import { errorMessage } from '@/engine/types';
import { color } from '@/ui/theme';
import { useEvent } from '@/ui/useEvent';

import type { StageProps } from './stage';

const HOLD = 260;
/** Lo que puede moverse un dedo sin dejar de ser un toque. */
const STILL = 7;
const CROP_MARGIN = 26;
const MAX_ZOOM = 16;

interface Camera {
  zoom: number;
  /** Punto del recorte que queda en el centro. */
  x: number;
  y: number;
}
const REST: Camera = { zoom: 1, x: 0.5, y: 0.5 };

type Drag =
  | { kind: 'none' }
  | { kind: 'pan'; camera: Camera }
  | { kind: 'paint'; path: Point[]; started: boolean }
  | { kind: 'grip'; grip: Grip; crop: Crop; started: boolean }
  | { kind: 'shape'; part: 'move' | 'a' | 'b'; mask: Mask & { kind: 'linear' | 'radial' }; from: Point; started: boolean }
  | { kind: 'pinch'; camera: Camera; span: number; middle: Point };

/** La foto revelada en directo, con sus gestos y las guías de cada herramienta. */
export function PhotoStage(props: StageProps) {
  const { uri, edit, mode, show, plain, clip, children } = props;
  const host = useRef<HTMLDivElement>(null);
  const [lab, setLab] = useState<PhotoLab | null>(null);
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const [camera, setCamera] = useState(REST);
  const [trail, setTrail] = useState<Point[] | null>(null);
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    host.current?.replaceChildren(canvas);
    let opened: PhotoLab | null = null;
    let alive = true;
    // Safari descarta los gráficos de una página que lleva rato en segundo plano: se vuelve a abrir la foto.
    const start = () =>
      photoStudio.open(uri, canvas).then(
        (next) => {
          if (!alive) return next.dispose();
          opened = next;
          setLab(next);
          live.current.onLab(next);
        },
        (error) => alive && live.current.onError(errorMessage(error)),
      );
    const lost = (event: Event) => {
      event.preventDefault();
      if (alive) live.current.onError('El móvil ha cerrado los gráficos para ahorrar memoria. Tus cambios están guardados: vuelve a abrir la foto.');
    };
    canvas.addEventListener('webglcontextlost', lost);
    void start();
    return () => {
      alive = false;
      canvas.removeEventListener('webglcontextlost', lost);
      opened?.dispose();
    };
  }, [uri]);

  const cropping = mode.kind === 'crop';
  // Al recortar se ve la foto entera, y el recuadro va encima.
  const shown = useMemo(() => (cropping ? { ...edit, crop: { ...edit.crop, x: 0, y: 0, w: 1, h: 1 }, effects: { ...NO_PHOTO_EFFECTS, fade: edit.effects.fade } } : edit), [cropping, edit]);

  const view = useMemo(() => {
    if (!lab || box.width === 0) return null;
    const size = croppedSize(lab, shown.crop);
    const margin = cropping ? CROP_MARGIN : 0;
    const scale = Math.min((box.width - margin * 2) / size.width, (box.height - margin * 2) / size.height) * (cropping ? 1 : camera.zoom);
    const [w, h] = [box.width / (size.width * scale), box.height / (size.height * scale)];
    const [x, y] = cropping ? [0.5, 0.5] : [camera.x, camera.y];
    return { x: x - w / 2, y: y - h / 2, w, h };
  }, [lab, box, shown.crop, cropping, camera]);

  const matrix = useMemo(() => (lab ? cropMatrix(lab, shown.crop) : null), [lab, shown.crop]);
  const back = useMemo(() => (matrix ? invert(matrix) : null), [matrix]);
  const toFrame = ([px, py]: Point): Point => (view ? [view.x + (px / box.width) * view.w, view.y + (py / box.height) * view.h] : [0, 0]);
  const toPhoto = (at: Point): Point => (matrix ? project(matrix, toFrame(at)) : [0, 0]);
  const toScreen = (at: Point): Point => {
    if (!back || !view) return [0, 0];
    const [x, y] = project(back, at);
    return [((x - view.x) / view.w) * box.width, ((y - view.y) / view.h) * box.height];
  };
  const long = lab ? Math.max(lab.width, lab.height) : 1;
  /** Puntos de pantalla que ocupa el lado mayor de la foto. */
  const perLong = lab && view ? (box.width / (view.w * croppedSize(lab, shown.crop).width)) * long : 1;

  // --- dibujo ---

  const frame = useRef(0);
  const measured = useRef(0);
  const paint = useEvent(() => {
    frame.current = 0;
    if (!lab || !view) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    lab.resize(Math.round(box.width * scale), Math.round(box.height * scale));
    lab.draw(shown, view, { plain, show, clip, free: cropping });
    if (!props.onHistogram) return;
    // Medir cuesta una lectura de la gráfica: como mucho, ocho veces por segundo.
    clearTimeout(measured.current);
    measured.current = window.setTimeout(() => lab && live.current.onHistogram?.(lab.histogram(live.current.edit)), 120);
  });
  const watching = !!props.onHistogram;
  useEffect(() => {
    if (!frame.current) frame.current = requestAnimationFrame(paint);
  }, [paint, lab, shown, view, plain, show, clip, watching]);
  useEffect(() => {
    if (!lab) return;
    lab.watch(() => {
      if (!frame.current) frame.current = requestAnimationFrame(paint);
    });
    return () => lab.watch(null);
  }, [lab, paint]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(measured.current);
    },
    [],
  );
  // Otro recorte es otra imagen: el acercamiento anterior ya no apunta a lo mismo.
  const [framed, setFramed] = useState(edit.crop);
  if (framed !== edit.crop) {
    setFramed(edit.crop);
    if (camera !== REST) setCamera(REST);
  }

  /** Grosor real del trazo: el dedo cubre menos foto cuanto más cerca está. */
  const reach = mode.kind === 'paint' ? round(mode.r / camera.zoom) : 0;

  // --- gestos ---

  const fingers = useRef(new Map<number, Point>());
  const drag = useRef<Drag>({ kind: 'none' });
  const press = useRef({ at: [0, 0] as Point, moved: false, timer: 0, held: false, last: 0 });

  const clampCamera = (c: Camera): Camera => {
    if (!lab) return c;
    const size = croppedSize(lab, edit.crop);
    const scale = Math.min(box.width / size.width, box.height / size.height) * c.zoom;
    const keep = (v: number, room: number) => (room >= 1 ? 0.5 : Math.max(room / 2, Math.min(1 - room / 2, v)));
    return { zoom: c.zoom, x: keep(c.x, box.width / (size.width * scale)), y: keep(c.y, box.height / (size.height * scale)) };
  };
  const zoomAt = (from: Camera, zoom: number, middle: Point, moved: Point): Camera => {
    if (!lab) return from;
    const size = croppedSize(lab, edit.crop);
    const base = Math.min(box.width / size.width, box.height / size.height);
    const next = Math.max(1, Math.min(MAX_ZOOM, zoom));
    const off = (axis: 0 | 1, z: number, at: Point) => (at[axis] - (axis ? box.height : box.width) / 2) / ((axis ? size.height : size.width) * base * z);
    // Lo que había entre los dedos sigue entre los dedos.
    return clampCamera({ zoom: next, x: from.x + off(0, from.zoom, middle) - off(0, next, moved), y: from.y + off(1, from.zoom, middle) - off(1, next, moved) });
  };

  const local = (event: PointerEvent): Point => {
    const r = host.current!.getBoundingClientRect();
    return [event.clientX - r.left, event.clientY - r.top];
  };

  const startDrag = (at: Point): Drag => {
    if (mode.kind === 'paint') return { kind: 'paint', path: [toPhoto(at)], started: false };
    if (mode.kind === 'crop') {
      const [x, y] = toFrame(at);
      const { crop } = edit;
      const touch = 30;
      const near = (v: number, edge: number, size: number) => Math.abs(v - edge) * size < touch;
      const [sw, sh] = view ? [box.width / view.w, box.height / view.h] : [1, 1];
      const inX = x > crop.x - touch / sw && x < crop.x + crop.w + touch / sw;
      const inY = y > crop.y - touch / sh && y < crop.y + crop.h + touch / sh;
      const gx = !inY ? 0 : near(x, crop.x, sw) ? -1 : near(x, crop.x + crop.w, sw) ? 1 : 0;
      const gy = !inX ? 0 : near(y, crop.y, sh) ? -1 : near(y, crop.y + crop.h, sh) ? 1 : 0;
      return { kind: 'grip', grip: { x: gx, y: gy }, crop, started: false };
    }
    if (mode.kind === 'shape') {
      const { mask } = mode;
      const [a, b] = handles(mask);
      const close = (p: Point) => Math.hypot(toScreen(p)[0] - at[0], toScreen(p)[1] - at[1]) < 30;
      return { kind: 'shape', part: close(a) ? 'a' : close(b) ? 'b' : 'move', mask, from: toPhoto(at), started: false };
    }
    return { kind: 'pan', camera };
  };

  /** Los dos puntos que se arrastran: los extremos de un degradado, o los radios de un óvalo. */
  const handles = (mask: Mask & { kind: 'linear' | 'radial' }): [Point, Point] => {
    if (mask.kind === 'linear') return [mask.from, mask.to];
    const a = (mask.turn * Math.PI) / 180;
    const at = (dx: number, dy: number): Point => [mask.center[0] + (dx * long) / lab!.width, mask.center[1] + (dy * long) / lab!.height];
    return [at(Math.cos(a) * mask.rx, Math.sin(a) * mask.rx), at(-Math.sin(a) * mask.ry, Math.cos(a) * mask.ry)];
  };

  const reshape = (mask: Mask & { kind: 'linear' | 'radial' }, part: 'move' | 'a' | 'b', from: Point, to: Point): Mask => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const shift = ([x, y]: Point): Point => [round(x + dx), round(y + dy)];
    if (mask.kind === 'linear') return { ...mask, from: part === 'b' ? mask.from : shift(mask.from), to: part === 'a' ? mask.to : shift(mask.to) };
    if (part === 'move') return { ...mask, center: shift(mask.center) };
    const [x, y] = [((to[0] - mask.center[0]) * lab!.width) / long, ((to[1] - mask.center[1]) * lab!.height) / long];
    const reach = Math.max(0.015, Math.hypot(x, y));
    return part === 'a' ? { ...mask, rx: round(reach), turn: Math.round((Math.atan2(y, x) * 180) / Math.PI) } : { ...mask, ry: round(reach) };
  };

  const down = useEvent((event: PointerEvent) => {
    if (!lab || (event.pointerType === 'mouse' && event.button !== 0)) return;
    host.current?.setPointerCapture?.(event.pointerId);
    const at = local(event);
    fingers.current.set(event.pointerId, at);
    clearTimeout(press.current.timer);
    if (fingers.current.size === 2) {
      const last = drag.current;
      if (last.kind === 'paint') {
        // El primer dedo de un pellizco no es una pincelada.
        props.onPaint(last.path, 'cancel', reach);
        setTrail(null);
      }
      if (press.current.held) props.onHold(false);
      press.current = { ...press.current, moved: true, held: false };
      const [a, b] = [...fingers.current.values()];
      drag.current = cropping ? { kind: 'none' } : { kind: 'pinch', camera, span: Math.hypot(a[0] - b[0], a[1] - b[1]), middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      return;
    }
    if (fingers.current.size > 2) return;
    drag.current = startDrag(at);
    press.current = { ...press.current, at, moved: false, held: false };
    if (mode.kind === 'look') {
      press.current.timer = window.setTimeout(() => {
        press.current.held = true;
        live.current.onHold(true);
      }, HOLD);
    }
    if (mode.kind === 'paint') setTrail([at]);
  });

  const move = useEvent((event: PointerEvent) => {
    if (!fingers.current.has(event.pointerId)) return;
    const at = local(event);
    fingers.current.set(event.pointerId, at);
    const now = drag.current;
    if (now.kind === 'pinch') {
      const [a, b] = [...fingers.current.values()];
      if (b) setCamera(zoomAt(now.camera, (now.camera.zoom * Math.hypot(a[0] - b[0], a[1] - b[1])) / Math.max(1, now.span), now.middle, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]));
      return;
    }
    const [dx, dy] = [at[0] - press.current.at[0], at[1] - press.current.at[1]];
    if (!press.current.moved) {
      if (Math.hypot(dx, dy) < (now.kind === 'paint' ? 2 : STILL)) return;
      press.current.moved = true;
      clearTimeout(press.current.timer);
    }
    if (press.current.held) return;
    if (now.kind === 'pan') setCamera(zoomAt(now.camera, now.camera.zoom, press.current.at, at));
    else if (now.kind === 'grip') {
      const crop = dragCrop(lab!, now.crop, now.grip, view ? (dx / box.width) * view.w : 0, view ? (dy / box.height) * view.h : 0);
      if (!now.started) props.onCrop(now.crop, 'start');
      now.started = true;
      props.onCrop(crop, 'move');
    } else if (now.kind === 'shape') {
      if (!now.started) props.onShape(now.mask, 'start');
      now.started = true;
      props.onShape(reshape(now.mask, now.part, now.from, toPhoto(at)), 'move');
    } else if (now.kind === 'paint') {
      const to = toPhoto(at);
      const last = now.path[now.path.length - 1];
      const step = Math.hypot((to[0] - last[0]) * lab!.width, (to[1] - last[1]) * lab!.height) / long;
      if (step < reach * 0.22) return;
      now.path = [...now.path, [round(to[0]), round(to[1])]];
      props.onPaint(now.path, now.started ? 'move' : 'start', reach);
      now.started = true;
      setTrail((t) => [...(t ?? []), at]);
    }
  });

  const up = useEvent((event: PointerEvent) => {
    if (!fingers.current.delete(event.pointerId)) return;
    clearTimeout(press.current.timer);
    const now = drag.current;
    if (fingers.current.size > 0) {
      // Al levantar un dedo del pellizco, el otro sigue moviendo la foto.
      const rest = [...fingers.current.values()][0];
      press.current.at = rest;
      drag.current = now.kind === 'pinch' ? { kind: 'pan', camera } : { kind: 'none' };
      return;
    }
    drag.current = { kind: 'none' };
    setTrail(null);
    if (press.current.held) {
      press.current.held = false;
      props.onHold(false);
      return;
    }
    if (event.type === 'pointercancel') {
      if (now.kind === 'paint') props.onPaint(now.path, 'cancel', reach);
      return;
    }
    if (now.kind === 'paint') {
      props.onPaint(now.path, now.started ? 'end' : 'start', reach);
      if (!now.started) props.onPaint(now.path, 'end', reach);
      return;
    }
    if (press.current.moved) return;
    const at = press.current.at;
    const twice = event.timeStamp - press.current.last < 320;
    press.current.last = twice ? 0 : event.timeStamp;
    if (mode.kind === 'tap') {
      const point = toPhoto(at);
      if (point.every((v) => v >= 0 && v <= 1)) props.onTap([round(point[0]), round(point[1])]);
    } else if (twice && !cropping && lab && view) {
      // Dos toques: la foto a su tamaño real, o entera otra vez.
      const size = croppedSize(lab, edit.crop);
      const fit = Math.min(box.width / size.width, box.height / size.height);
      setCamera(camera.zoom > 1.01 ? REST : zoomAt(camera, Math.max(2.5, 1 / (fit * Math.min(2, window.devicePixelRatio || 1))), at, at));
    }
  });

  const wheel = useEvent((event: WheelEvent) => {
    event.preventDefault();
    if (cropping) return;
    const r = host.current!.getBoundingClientRect();
    const at: Point = [event.clientX - r.left, event.clientY - r.top];
    setCamera((c) => zoomAt(c, c.zoom * Math.exp(-event.deltaY * 0.004), at, at));
  });

  useEffect(() => {
    const area = host.current?.parentElement;
    if (!area) return;
    const still = (event: Event) => event.preventDefault();
    const list: [string, (event: never) => void][] = [
      ['pointerdown', down],
      ['pointermove', move],
      ['pointerup', up],
      ['pointercancel', up],
      ['wheel', wheel],
      // Safari abre su propio menú, lupa y zoom si no se le dice que no.
      ['contextmenu', still],
      ['touchstart', still],
      ['gesturestart', still],
    ];
    for (const [name, on] of list) area.addEventListener(name, on as EventListener, { passive: false });
    return () => {
      for (const [name, on] of list) area.removeEventListener(name, on as EventListener);
    };
  }, [down, move, up, wheel]);

  const onLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => setBox({ width: Math.round(layout.width), height: Math.round(layout.height) });

  return (
    <View style={styles.root} onLayout={onLayout} accessibilityLabel="Foto">
      <div style={{ position: 'absolute', inset: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', overflow: 'hidden' }}>
        <div ref={host} style={{ position: 'absolute', inset: 0 }} />
        {lab && view && !plain ? (
          <Svg width={box.width} height={box.height} style={styles.guides}>
            {cropping ? <CropGuides crop={edit.crop} at={(x, y) => [((x - view.x) / view.w) * box.width, ((y - view.y) / view.h) * box.height]} size={box} /> : null}
            {mode.kind === 'shape' ? <ShapeGuides mask={mode.mask} at={toScreen} handles={handles(mode.mask)} reach={perLong} /> : null}
            {mode.kind === 'paint' && trail && trail.length > 0 ? (
              <Path d={trail.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('') + (trail.length === 1 ? 'l0.01 0' : '')} stroke="#FFFFFF" strokeOpacity={0.32} strokeWidth={Math.max(2, reach * perLong * 2)} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            ) : null}
          </Svg>
        ) : null}
      </div>
      {children}
    </View>
  );
}

const round = (n: number) => Math.round(n * 10000) / 10000;

function CropGuides({ crop, at, size }: { crop: Crop; at: (x: number, y: number) => Point; size: Size }) {
  const [x0, y0] = at(crop.x, crop.y);
  const [x1, y1] = at(crop.x + crop.w, crop.y + crop.h);
  const [w, h] = [x1 - x0, y1 - y0];
  const arm = Math.min(22, w / 3, h / 3);
  const corners = [
    [x0, y0, 1, 1],
    [x1, y0, -1, 1],
    [x1, y1, -1, -1],
    [x0, y1, 1, -1],
  ];
  const sides = [
    [(x0 + x1) / 2, y0, 1, 0],
    [(x0 + x1) / 2, y1, 1, 0],
    [x0, (y0 + y1) / 2, 0, 1],
    [x1, (y0 + y1) / 2, 0, 1],
  ];
  return (
    <G>
      <Path d={`M0 0H${size.width}V${size.height}H0ZM${x0} ${y0}V${y1}H${x1}V${y0}Z`} fill="#000000" fillOpacity={0.62} fillRule="evenodd" />
      {[1, 2].map((i) => (
        <G key={i}>
          <Line x1={x0 + (w * i) / 3} x2={x0 + (w * i) / 3} y1={y0} y2={y1} stroke="#FFFFFF" strokeOpacity={0.28} strokeWidth={1} />
          <Line x1={x0} x2={x1} y1={y0 + (h * i) / 3} y2={y0 + (h * i) / 3} stroke="#FFFFFF" strokeOpacity={0.28} strokeWidth={1} />
        </G>
      ))}
      <Rect x={x0} y={y0} width={w} height={h} stroke="#FFFFFF" strokeOpacity={0.7} strokeWidth={1} fill="none" />
      {corners.map(([x, y, sx, sy]) => (
        <Path key={`${sx}${sy}`} d={`M${x + arm * sx} ${y - sy}H${x - sx}V${y + arm * sy}`} stroke="#FFFFFF" strokeWidth={3.5} fill="none" />
      ))}
      {sides.map(([x, y, sx, sy], i) => (
        <Line key={i} x1={x - (arm / 2) * sx} x2={x + (arm / 2) * sx} y1={y - (arm / 2) * sy} y2={y + (arm / 2) * sy} stroke="#FFFFFF" strokeWidth={3.5} />
      ))}
    </G>
  );
}

function ShapeGuides({ mask, at, handles: [a, b], reach }: { mask: Mask & { kind: 'linear' | 'radial' }; at: (p: Point) => Point; handles: [Point, Point]; reach: number }) {
  const [pa, pb] = [at(a), at(b)];
  if (mask.kind === 'linear') {
    const [dx, dy] = [pb[0] - pa[0], pb[1] - pa[1]];
    const size = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [(-dy / size) * 900, (dx / size) * 900];
    return (
      <G>
        {[pa, pb].map(([x, y], i) => (
          <Line key={i} x1={x - nx} y1={y - ny} x2={x + nx} y2={y + ny} stroke="#FFFFFF" strokeOpacity={i ? 0.45 : 0.9} strokeWidth={1.25} strokeDasharray={i ? '5 5' : undefined} />
        ))}
        <Line x1={pa[0]} y1={pa[1]} x2={pb[0]} y2={pb[1]} stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={1} />
        <Handle at={pa} solid />
        <Handle at={pb} />
      </G>
    );
  }
  const middle = at(mask.center);
  const turn = (Math.atan2(pa[1] - middle[1], pa[0] - middle[0]) * 180) / Math.PI;
  return (
    <G>
      <G transform={`translate(${middle[0]} ${middle[1]}) rotate(${turn})`}>
        <Ellipse cx={0} cy={0} rx={mask.rx * reach} ry={mask.ry * reach} stroke="#FFFFFF" strokeOpacity={0.9} strokeWidth={1.25} fill="none" />
        <Ellipse cx={0} cy={0} rx={mask.rx * reach * (1 - mask.feather)} ry={mask.ry * reach * (1 - mask.feather)} stroke="#FFFFFF" strokeOpacity={0.4} strokeWidth={1} strokeDasharray="5 5" fill="none" />
      </G>
      <Circle cx={middle[0]} cy={middle[1]} r={4} fill="#FFFFFF" />
      <Handle at={pa} solid />
      <Handle at={pb} />
    </G>
  );
}

const Handle = ({ at: [x, y], solid }: { at: Point; solid?: boolean }) => <Circle cx={x} cy={y} r={9} fill={solid ? '#FFFFFF' : '#000000'} stroke="#FFFFFF" strokeWidth={2} />;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg, overflow: 'hidden' },
  guides: { position: 'absolute', left: 0, top: 0, pointerEvents: 'none' } as never,
});
