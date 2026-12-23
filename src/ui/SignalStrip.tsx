import { useId, useMemo } from 'react';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

import type { FrameSample } from '@/core/types';

import { color } from './theme';

interface Props {
  samples: FrameSample[] | null;
  duration: number;
  width: number;
  height: number;
  /** Tramos elegidos, en segundos del archivo. */
  windows: { start: number; duration: number }[];
}

/** El movimiento medido a lo largo del archivo. Lo iluminado es lo que entra en el montaje. */
export function SignalStrip({ samples, duration, width, height, windows }: Props) {
  const id = useId();
  const path = useMemo(() => curve(samples ?? [], duration, width, height), [samples, duration, width, height]);
  if (width <= 0 || duration <= 0) return null;
  return (
    <Svg width={width} height={height}>
      <Defs>
        <ClipPath id={id}>
          {windows.map((w, i) => (
            <Rect key={i} x={(w.start / duration) * width} y={0} width={(w.duration / duration) * width} height={height} />
          ))}
        </ClipPath>
      </Defs>
      <Path d={path} fill="rgba(255,255,255,0.16)" />
      <G clipPath={`url(#${id})`}>
        <Path d={path} fill={color.beam} />
      </G>
    </Svg>
  );
}

function curve(samples: FrameSample[], duration: number, width: number, height: number): string {
  const floor = 2;
  if (samples.length < 2) return `M0 ${height} V${height - floor} H${width} V${height} Z`;
  // Media de tres para quitar el temblor sin esconder los picos.
  const smooth = samples.map((_, i) => {
    const near = samples.slice(Math.max(0, i - 1), i + 2);
    return near.reduce((s, x) => s + x.motion, 0) / near.length;
  });
  const sorted = [...smooth].sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * 0.95)] || 1;
  const points = samples.map((s, i) => ({
    x: (s.t / duration) * width,
    y: height - floor - Math.min(1, smooth[i] / top) * (height - floor - 2),
  }));
  let d = `M0 ${height} L0 ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    d += ` Q${a.x.toFixed(1)} ${a.y.toFixed(1)} ${((a.x + b.x) / 2).toFixed(1)} ${((a.y + b.y) / 2).toFixed(1)}`;
  }
  return `${d} L${width} ${points[points.length - 1].y.toFixed(1)} L${width} ${height} Z`;
}
