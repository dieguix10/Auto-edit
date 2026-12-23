import { StyleSheet, View } from 'react-native';

import { FADE_SECONDS, STYLES } from '@/core/styles';
import type { EditSettings } from '@/core/types';

import { color } from './theme';

const WINDOW = 15;

/**
 * Quince segundos de montaje a escala: cada bloque es un plano con la duración que usa ese estilo.
 * No es un adorno, sale de los mismos números que el planificador.
 */
export function RhythmStrip({
  style,
  transitions = 'none',
  height = 28,
  active = false,
  pace = 1,
}: Pick<EditSettings, 'style'> & { transitions?: EditSettings['transitions']; height?: number; active?: boolean; pace?: number }) {
  const profile = STYLES[style];
  const shots: number[] = [];
  let left = WINDOW;
  for (let i = 0; left > 0.01; i++) {
    const length = Math.min(left, (profile.shotLength == null ? WINDOW : profile.shotLength / pace) * profile.rhythm[i % profile.rhythm.length]);
    shots.push(length);
    left -= length;
  }
  return (
    <View style={[styles.strip, { height, gap: 2 + FADE_SECONDS[transitions] * 10 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {shots.map((length, i) => (
        <View key={i} style={{ flex: length, borderRadius: 3, backgroundColor: active ? color.beam : color.text, opacity: active ? 1 : 0.22 }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ strip: { flexDirection: 'row' } });
