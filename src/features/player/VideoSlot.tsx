import { useVideoPlayer, VideoView } from 'expo-video';
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';

import type { SlotHandle } from './slot';

export const VideoSlot = forwardRef<SlotHandle>(function VideoSlot(_, ref) {
  const player = useVideoPlayer(null, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0;
  });
  const source = useRef<string | null>(null);
  const loading = useRef(false);
  const wantsPlay = useRef(false);
  const target = useRef<{ at: number; since: number } | null>(null);

  useImperativeHandle(ref, () => {
    const seek = (at: number) => {
      target.current = { at, since: Date.now() };
      player.currentTime = at;
    };
    return {
      load(uri, at) {
        player.pause();
        wantsPlay.current = false;
        if (source.current === uri && !loading.current) {
          seek(at);
          return;
        }
        source.current = uri;
        loading.current = true;
        target.current = { at, since: Date.now() };
        player
          .replaceAsync(uri)
          .then(() => {
            if (source.current !== uri) return;
            loading.current = false;
            seek(target.current?.at ?? at);
            if (wantsPlay.current) player.play();
          })
          .catch(() => {
            loading.current = false;
          });
      },
      play() {
        wantsPlay.current = true;
        if (!loading.current) player.play();
      },
      pause() {
        wantsPlay.current = false;
        player.pause();
      },
      time() {
        const now = player.currentTime;
        const goal = target.current;
        if (!goal) return now;
        // La búsqueda es asíncrona: hasta que llega, currentTime aún da la posición anterior.
        const arrived = Math.abs(now - goal.at) < 0.4 || (!loading.current && Date.now() - goal.since > 800);
        if (!arrived) return goal.at;
        target.current = null;
        return now;
      },
      ended: () => !loading.current && player.duration > 0 && player.currentTime >= player.duration - 0.03,
    };
  }, [player]);

  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />;
});
