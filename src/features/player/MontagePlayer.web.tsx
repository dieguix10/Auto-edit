import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { aspectOf } from '@/core/output';
import { sources } from '@/data/sources';
import { Preview } from '@/engine/web/preview';
import { composeMontage } from '@/pipeline/compose';
import { landed } from '@/ui/nav.web';
import { Sweep } from '@/ui/Sweep';
import { color, radius } from '@/ui/theme';

import type { PlayerHandle, PlayerProps } from './types';

export type { PlayerHandle } from './types';

/** Vista previa en el navegador: un lienzo que dibuja el mismo motor que exporta. */
export const MontagePlayer = forwardRef<PlayerHandle, PlayerProps>(function MontagePlayer(props, ref) {
  const { clips, media, settings, maxWidth, maxHeight } = props;
  const host = useRef<HTMLDivElement>(null);
  const preview = useRef<Preview | null>(null);
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });

  const aspect = aspectOf(settings.format);
  const width = Math.round(Math.min(maxWidth, maxHeight * aspect));
  const height = Math.round(width / aspect);

  useEffect(() => {
    const p = new Preview({
      onTime: (t) => live.current.onTime?.(t),
      onPlaying: (v) => live.current.onPlaying?.(v),
      onCanvas: (canvas) => {
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
        host.current?.replaceChildren(canvas);
      },
    });
    preview.current = p;
    return () => {
      preview.current = null;
      p.dispose();
    };
  }, []);

  useEffect(() => {
    if (width <= 0) return;
    let alive = true;
    // Más de dos puntos por píxel no se aprecia y cuesta batería.
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
    // Preparar los gráficos ocupa el móvil un momento: primero, que termine de entrar la pantalla.
    void landed().then(() => alive && preview.current?.resize(even(width), even(height)));
    return () => {
      alive = false;
    };
  }, [width, height]);

  useEffect(() => {
    let alive = true;
    void Promise.all([composeMontage(clips, media, settings, sources), landed()]).then(([montage]) => {
      if (alive) preview.current?.setMontage(montage);
    });
    return () => {
      alive = false;
    };
  }, [clips, media, settings]);

  useImperativeHandle(ref, () => ({
    play: (muted) => preview.current?.play(muted),
    pause: () => preview.current?.pause(),
    seek: (t) => preview.current?.seek(t),
  }), []);

  return (
    <View style={[styles.frame, { width, height }]} accessibilityLabel="Vista previa del montaje">
      <Sweep />
      <div ref={host} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
    </View>
  );
});

const styles = StyleSheet.create({
  frame: { backgroundColor: color.surface, borderRadius: radius.s, overflow: 'hidden', alignSelf: 'center' },
});
